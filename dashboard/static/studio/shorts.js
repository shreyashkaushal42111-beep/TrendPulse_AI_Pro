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
    function same(a,b) {
        return !!a && !!b && a.id===b.id && fields.every(key=>a[key]===b[key]);
    }
    return {fields,stages,valid,select,csv,videoLink,same};
})();
if (typeof module!=="undefined") module.exports=ShortPlans;
else (() => {
    const get=id=>document.getElementById("short-"+id);
    const {fields,stages,valid,select,csv,videoLink,same}=ShortPlans;
    const key="trendpulse.shorts.v1";
    const node=(tag,text,cls="")=>{const el=document.createElement(tag);el.textContent=text;el.className=cls;return el;};
    const channel=(new URLSearchParams(location.search).get("channel")||"").slice(0,120);
    const dialog=get("editor"),form=get("form"),search=get("search");
    const root=document.getElementById("shorts"), account=root.dataset.account;
    const moveDialog=get("import"), submit=form.querySelector("[type=submit]");
    let plans=[],filter="All",editing=null,draftId=null,deleted=null,busy=false,serial=0,reading=false;
    function status(message, failure=false) {
        const target=dialog.open?get("issue"):moveDialog?.open?get("move-issue"):get("status");
        target.textContent=message;
        target.classList.toggle("failure",failure);
    }
    function browserPlans() {
        const list=JSON.parse(localStorage.getItem(key)||"[]");
        if (!Array.isArray(list) || !list.every(valid)) throw new Error();
        return list;
    }
    function loadBrowser() {
        try {
            const list=browserPlans();
            if (account) {
                get("browser").hidden=!list.length;
                get("browser-count").textContent=list.length+" browser plan"+(list.length===1?"":"s")+" on this device";
            } else {
                plans=list;
                render();
            }
        } catch {
            if (!account) status("Cannot read browser plans. Check storage permissions.",true);
            else get("browser").hidden=true;
        }
    }
    function lock(value) {
        busy=value;
        if (value) serial++;
        for (const selector of [".planner-tools",".planner-toolbar","#short-list",".short-feedback",
                                "#short-empty","#short-browser","#short-refresh"]) {
            const element=root.querySelector(selector);
            if (element) element.inert=value;
        }
        for (const modal of [dialog,moveDialog]) if (modal) modal.inert=value;
    }
    async function request(payload) {
        const headers={"X-Planner-Account":account};
        const options={headers,cache:"no-store",mode:"same-origin"};
        if (payload) {
            options.method="POST";
            headers["Content-Type"]="application/json";
            headers["X-CSRFToken"]=form.elements.csrfmiddlewaretoken.value;
            options.body=JSON.stringify(payload);
        }
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),20000);
        try {
            const response=await fetch(root.dataset.api,{...options,signal:controller.signal});
            if (response.status===401 || response.status===403) {
                // Never fall back to writing a private plan into shared guest storage.
                plans=[];deleted=null;render();
                if (!dialog.open && !moveDialog.open) location.reload();
                throw new Error("Sign in to the same account again and reload. Copy any unsaved text first.");
            }
            const result=await response.json();
            if (response.status===400) throw new Error(result.error);
            if ((!response.ok && response.status!==409) || !Array.isArray(result.plans) ||
                !result.plans.every(p=>valid(p) && typeof p.revision==="string")) throw new Error();
            return {...result,conflict:response.status===409};
        } catch (error) {
            if (error.constructor===Error && error.message) throw error;
            throw new Error("Could not sync. Check your connection and try again.");
        } finally {clearTimeout(timer);}
    }
    async function refresh(manual=false) {
        if (!account || busy || reading || dialog.open || moveDialog.open || document.hidden) return;
        const version=serial;
        reading=true;
        try {
            const result=await request();
            if (version!==serial || dialog.open || moveDialog.open) return;
            if (JSON.stringify(result.plans)!==JSON.stringify(plans)) {
                plans=result.plans;
                if (deleted && plans.some(p=>p.id===deleted.id)) deleted=null;
                render();status("Updated from your account.");
            } else if (manual || get("status").classList.contains("failure")) status("Up to date.");
        } catch (error) {
            if (version===serial && !dialog.open && !moveDialog.open) status(error.message,true);
        } finally {reading=false;}
    }
    async function save(action,plan) {
        if (busy) return false;
        if (!valid(plan)) {status("Check the title, link and date.",true);return false;}
        lock(true);
        try {
            if (account) {
                const result=await request({action,plan});
                plans=result.plans;
                if (result.conflict) {
                    render();
                    if (dialog.open) {
                        get("copy").hidden=false;
                        submit.hidden=true;
                    }
                    status(result.error+(dialog.open?" Save your version as a copy or cancel to see the latest.":" Review the latest list."),true);
                    return false;
                }
            } else {
                const list=browserPlans();
                const existing=list.find(p=>p.id===plan.id);
                if (action==="create"?existing:!existing) {
                    loadBrowser();status("Browser plans have changed. Please reopen the plan.",true);return false;
                }
                const next=action==="create"?[plan,...list]:action==="remove"?
                    list.filter(p=>p.id!==plan.id):list.map(p=>p.id===plan.id?plan:p);
                localStorage.setItem(key,JSON.stringify(next));
                plans=next;
            }
            return true;
        } catch (error) {
            status(account?error.message:"Could not save. Check browser storage and permissions.",true);
            return false;
        } finally {lock(false);}
    }
    function edit(plan) {
        form.reset();
        editing=plan||null;
        // Keep the same ID when retrying a save after losing the response.
        draftId=plan?.id||crypto.randomUUID();
        get("heading").textContent=plan?"Edit Short":"Add Short";
        get("issue").textContent="";
        get("copy").hidden=true;
        submit.hidden=false;
        for (const f of fields) get(f).value=plan?.[f]??({stage:"Idea",channel}[f]||"");
        dialog.showModal();
    }
    get("copy").onclick=()=>{
        editing=null;draftId=crypto.randomUUID();get("copy").hidden=true;submit.hidden=false;
        form.requestSubmit();
    };
    form.onsubmit=async event=>{
        event.preventDefault();
        const next={id:draftId,revision:editing?.revision};
        for (const f of fields) next[f]=get(f).value.trim();
        if (!videoLink(next.url)) {
            FieldErrors.set(get("url"),"Use an HTTPS YouTube video or Shorts link.");
            get("url").focus();
            return;
        }
        if (!await save(editing?"update":"create",next)) return;
        dialog.close();
        filter="All";search.value="";deleted=null;
        status(account?"Saved to your account.":"Saved in this browser.");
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
            const link=node("a","YouTube ↗","yt-watch");link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";info.append(link);
        }
        if (item.notes) {
            const note=node("details","");note.append(node("summary","Notes"),node("p",item.notes));info.append(note);
        }
        const actions=node("div","","short-buttons");
        const stage=node("select","");
        stage.setAttribute("aria-label","Stage for "+item.title);
        for (const option of stages) stage.add(new Option(option,option));
        stage.value=item.stage;
        stage.onchange=async()=>{
            if (!await save("update",{...item,stage:stage.value})) {stage.value=item.stage;return;}
            deleted=null;
            status("Moved to "+stage.value+".");render();
        };
        const change=node("button","Edit","quiet"),remove=node("button","Remove","quiet");
        change.onclick=()=>edit(item);
        remove.onclick=async()=>{
            if (!await save("remove",item)) return;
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
    get("undo").onclick=async()=>{
        if (!deleted || !await save("create",deleted)) return;
        deleted=null;status("Restored.");render();
    };
    get("export").onclick=()=>{
        const link=node("a","");
        link.href=URL.createObjectURL(new Blob([csv(plans)],{type:"text/csv;charset=utf-8"}));
        link.download="TrendPulse-Shorts.csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
    };
    search.value=channel;
    search.oninput=render;
    if (account) {
        plans=JSON.parse(get("data").textContent);
        get("data").remove();
        render();
        get("refresh").onclick=()=>refresh(true);
        window.addEventListener("focus",()=>refresh());
        window.addEventListener("pageshow",event=>{if (event.persisted) refresh();});
        document.addEventListener("visibilitychange",()=>refresh());
        setInterval(()=>refresh(),45000);

        const options=get("options"),all=get("all"),move=get("move");
        let candidates=[];
        function updateSelection() {
            const count=options.querySelectorAll("input:checked").length;
            all.checked=count===candidates.length;
            all.indeterminate=count>0 && count<candidates.length;
            move.disabled=count===0;
            move.textContent=count?"Move selected ("+count+")":"Move selected";
        }
        get("review").onclick=()=>{
            try {candidates=browserPlans();}
            catch {status("Check your browser storage and try again.",true);return;}
            if (!candidates.length) {loadBrowser();return;}
            get("move-issue").textContent="";
            options.replaceChildren(...candidates.map(p=>{
                const label=node("label","","move-option"),check=node("input","");
                check.type="checkbox";
                label.append(check,node("span",[p.title,p.channel,p.stage].filter(Boolean).join(" · ")));
                return label;
            }));
            updateSelection();moveDialog.showModal();
        };
        options.onchange=updateSelection;
        all.onchange=()=>{
            for (const checkbox of options.querySelectorAll("input")) checkbox.checked=all.checked;
            updateSelection();
        };
        get("back").onclick=()=>moveDialog.close();
        move.onclick=async()=>{
            const selected=candidates.filter((_,i)=>options.children[i].firstChild.checked);
            if (busy || !selected.length) return;
            lock(true);
            try {
                const confirmed=new Map();
                for (let i=0;i<selected.length;i+=100) {
                    const batch=selected.slice(i,i+100);
                    const result=await request({action:"import",plans:batch});
                    plans=result.plans;
                    const saved=new Map(plans.map(p=>[p.id,p]));
                    for (const p of batch) if (same(p,saved.get(p.id))) confirmed.set(p.id,p);
                }
                // Re-read to keep changes and additions from another guest tab.
                const latest=browserPlans();
                const left=latest.filter(p=>!same(p,confirmed.get(p.id)));
                if (left.length) localStorage.setItem(key,JSON.stringify(left));
                else localStorage.removeItem(key);
                moveDialog.close();
                search.value="";filter="All";deleted=null;
                const moved=latest.length-left.length;
                status(moved===selected.length?"Moved to your account.":"Some plans changed. Different versions were kept in this browser.",moved!==selected.length);
            } catch (error) {
                status(error.constructor===Error && error.message || "Could not finish moving plans. Check browser storage and retry.",true);
            } finally {lock(false);render();loadBrowser();}
        };
    }
    for (const modal of [dialog,moveDialog]) if (modal) {
        modal.addEventListener("cancel",event=>{if (busy) event.preventDefault();});
    }
    window.addEventListener("storage",event=>{
        if (event.key===key || event.key===null) {
            if (!account) deleted=null;
            loadBrowser();
        }
    });
    loadBrowser();
})();
