"use strict";
(()=>{
    const {filter,measure,limit,id,label}=ChannelData;
    const {value,labels,ranking,importCSV}=CreatorData;
    const {format}=AskAnalysis;
    const get=key=>document.getElementById("cx-"+key);
    const node=(tag,text="",cls="")=>{
        const el=document.createElement(tag);
        el.textContent=text;
        if (cls) el.className=cls;
        return el;
    };
    const link=(title,url)=>{
        const el=node(url?"a":"span",title);
        if (url) {
            el.href=url;
            el.target="_blank";
            el.rel="noopener noreferrer";
        }
        return el;
    };
    const samples=JSON.parse(get("sample").textContent);
    const params=new URLSearchParams(location.search);
    const seed=samples.find(c=>c.name===params.get("archive"));
    const archive=seed?[seed,...samples.filter(c=>c!==seed)]:samples;
    const sets={public:[],archive:archive.slice(0,2),csv:[]};
    const modes={public:"YouTube public uploads",archive:"India archive",csv:"Private Studio files"};
    let mode=params.has("handle")||!samples.length?"public":"archive";
    let groups=[],busy=false,report=null,exporting=false;
    const query=get("filter"),size=get("size"),period=get("period"),metric=get("metric"),input=get("input");
    const lookup=get("lookup");
    if (params.get("handle")) input.value=params.get("handle").slice(0,300)+", ";
    const titles={public:"Public totals and up to 20 recent uploads per channel. Results can be cached for 15 minutes.",
        archive:"Example from the India archive. Channels are grouped by recorded name. Enter public handles above to start a separate comparison.",
        csv:"Choose a separate Studio video table for each channel. Use distinct file names. Up to 8 MB and 20,000 rows per file. Files stay in this tab."};
    const setMessage=message=>get("message").textContent=message;
    function select(next) {
        mode=next;
        setMessage("");
        for (const key of Object.keys(sets)) get(key).setAttribute("aria-pressed",String(key===mode));
        get("picker").hidden=mode!=="archive";
        get("upload").hidden=mode!=="csv";
        get("source").textContent=titles[mode];
        get("full").hidden=mode!=="csv";
        updateList();
    }
    function updateList() {
        const list=sets[mode];
        get("clear").disabled=!list.length;
        get("add").textContent=sets.public.length?"Add to comparison":"Compare";
        get("chips").replaceChildren();
        for (const c of filter(list,{size:20}).groups) {
            const chip=node("div","","cx-chip");
            chip.style.setProperty("--channel",c.color);
            const title=node("span",c.name);
            title.title=c.publicChannel?.handle||c.name;
            const remove=node("button","×");
            remove.type="button";
            remove.setAttribute("aria-label","Remove "+c.name);
            remove.onclick=()=>{
                sets[mode]=list.filter(other=>id(other)!==id(c));
                setMessage("");
                updateList();
            };
            chip.append(node("b",c.letter),title,remove);
            get("chips").append(chip);
        }
        const selected=new Set(sets.archive.map(id));
        const available=samples.filter(c=>!selected.has(id(c))).sort((a,b)=>a.name.localeCompare(b.name));
        get("select").replaceChildren(...available.map(c=>new Option(c.name+" ("+c.rows.length+")",c.name)));
        get("pick").disabled=!available.length || list.length>=limit;
        get("open").disabled=list.length>=limit;
        const fields=Object.keys(labels).filter(k=>list.some(c=>c.rows.some(r=>Number.isFinite(value(r,k)))));
        metric.replaceChildren(...fields.map(k=>new Option(labels[k],k)));
        if (!fields.length) metric.add(new Option("Views","views"));
        reset();
    }
    function reset() {
        period.value="0";
        query.value="";
        size.value=mode==="csv"?"0":"20";
        metric.selectedIndex=0;
        get("order").value="top";
        render();
    }
    function drawBars(parent,items,key) {
        const max=Math.max(0,...items.map(p=>p.amount??0));
        const min=Math.min(0,...items.map(p=>p.amount??0));
        const span=max-min||1;
        for (const p of items) {
            const block=node("div","","cx-bar");
            const caption=node("div","","cx-row");
            caption.append(link(label(p.c),p.c.publicChannel?.url),node("strong",Number.isFinite(p.amount)?format(p.amount,key):"—"));
            const track=node("div","","cx-track"),fill=node("div");
            if (Number.isFinite(p.amount)) {
                fill.style.left=100*(Math.min(0,p.amount)-min)/span+"%";
                fill.style.width=100*Math.abs(p.amount)/span+"%";
                fill.style.background=p.c.color;
                track.append(fill);
            }
            block.append(caption,track);
            if (p.note) block.append(node("small",p.note));
            parent.append(block);
        }
    }
    function drawTotals() {
        const totals=get("totals");
        totals.hidden=mode!=="public";
        totals.replaceChildren();
        if (totals.hidden) return;
        for (const [key,title] of [["subscribers","Subscribers"],["views","Channel views"],["videos","Public videos"]]) {
            const panel=node("article","","cx-panel");
            panel.append(node("h2",title));
            drawBars(panel,groups.map(c=>({c,amount:c.publicChannel[key]})),key);
            totals.append(panel);
        }
    }
    function drawPlots() {
        const key=metric.value;
        get("bar-title").textContent="Average "+labels[key].toLowerCase();
        get("bar-note").textContent=key==="rate"?"Mean of measured rates per video.":"Per upload with a reported count.";
        const bars=get("bars");
        bars.replaceChildren();
        drawBars(bars,groups.map(c=>{
            const {count,amount}=measure(c.rows,key);
            return {c,amount,note:count+" of "+c.rows.length+" measured"};
        }),key);
        drawLines(key);
        drawVideos();
    }
    function drawLines(key) {
        const chart=get("lines"), read=get("read");
        chart.replaceChildren();
        read.replaceChildren();
        get("line-title").textContent=labels[key]+" by upload";
        const series=groups.map(c=>({c,rows:c.rows.slice(0,20).reverse()}));
        const n=Math.max(...series.map(s=>s.rows.length));
        const values=series.flatMap(s=>s.rows.map(r=>value(r,key))).filter(Number.isFinite);
        if (!values.length) {
            chart.append(node("p","No measured values for this selection."));
            return;
        }
        const min=Math.min(0,...values),max=Math.max(0,...values);
        const x=i=>n===1?50:4+i*92/(n-1);
        const y=v=>95-90*(v-min)/(max-min||1);
        const svg=name=>document.createElementNS("http://www.w3.org/2000/svg",name);
        const graph=svg("svg");
        graph.setAttribute("viewBox","0 0 600 100");
        graph.setAttribute("preserveAspectRatio","none");
        graph.setAttribute("aria-hidden","true");
        chart.append(graph);
        const dots=[];
        function highlight(btn,c,r,v) {
            for (const dot of dots) dot.setAttribute("aria-pressed",String(dot===btn));
            read.replaceChildren(node("b",label(c)+" · "+format(v,key)+" "+labels[key]+(r.date?" · "+r.date:"")),link(r.title,r.url));
            read.firstChild.style.color=c.color;
        }
        let firstSeriesEnd;
        for (const {c,rows} of series) {
            let previous=null;
            rows.forEach((r,i)=>{
                const amount=value(r,key);
                if (!Number.isFinite(amount)) {previous=null;return;}
                const left=x(n-rows.length+i),top=y(amount);
                if (previous) {
                    const line=svg("line");
                    for (const [k,v] of Object.entries({x1:previous.left*6,y1:previous.top,x2:left*6,y2:top,stroke:c.color}))
                        line.setAttribute(k,String(v));
                    graph.append(line);
                }
                previous={left,top};
                const dot=node("button");
                dot.type="button";
                dot.style.left=left+"%";
                dot.style.top=top+"%";
                dot.style.background=c.color;
                dot.title=label(c)+" · "+r.title+" · "+format(amount,key)+" "+labels[key];
                dot.setAttribute("aria-label",dot.title);
                dot.onclick=dot.onfocus=()=>highlight(dot,c,r,amount);
                dots.push(dot);
                chart.append(dot);
            });
            if (!firstSeriesEnd && dots.length) firstSeriesEnd=dots.at(-1);
        }
        firstSeriesEnd.onclick();
        const axis=node("div","","cx-row");
        axis.append(node("small","Low · "+format(min,key)),node("small","High · "+format(max,key)));
        chart.append(axis);
    }
    function drawVideos() {
        const panel=get("lists");
        panel.replaceChildren();
        const k=metric.value;
        for (const c of groups) {
            const card=node("article","","cx-panel");
            card.style.setProperty("--channel",c.color);
            card.append(node("h3",label(c)));
            const rows=get("order").value==="top"?ranking(c.rows,k):c.rows;
            if (!rows.length) card.append(node("p",c.rows.length?"No values reported.":"No matching uploads."));
            for (const r of rows.slice(0,3)) {
                const row=node("div","","cx-video");
                row.append(link(r.title,r.url),node("small",(r.date||"Undated")+" · "+format(value(r,k),k)+" "+labels[k]));
                card.append(row);
            }
            panel.append(card);
        }
    }

    function syncExport() {
        get("pdf").disabled=busy || exporting || !report?.canExport;
        get("pdf").textContent=exporting?"Preparing PDF…":"Download PDF";
    }
    get("pdf").onclick=async()=>{
        if (busy || exporting || !report?.canExport) return;
        const selection=report;
        exporting=true;
        syncExport();
        get("export-status").textContent="";
        try {
            const bytes=await ChannelReport.create(selection,get("pdf").dataset);
            if (selection===report) ChannelReport.download(bytes);
            else get("export-status").textContent="The selection changed. Download again to use your latest filters.";
        } catch (error) {
            console.error("PDF export failed",error);
            get("export-status").textContent="The PDF could not be created. Check your connection and try again.";
        } finally {
            exporting=false;
            syncExport();
        }
    };
    function drawInsights() {
        const cards=get("highlights");
        cards.replaceChildren();
        cards.hidden=!report.canExport;
        for (const m of report.metrics) {
            const card=node("button","","cx-highlight");
            card.type="button";
            card.setAttribute("aria-pressed",String(metric.value===m.key));
            card.title="Measured uploads · "+m.coverage;
            if (m.leaders.length===1) card.style.setProperty("--channel",m.leaders[0].c.color);
            card.append(node("small",m.title),node("strong",m.result),node("b",m.leader),node("small",m.gap));
            if (m.entries.some(x=>x.count<x.c.rows.length || !x.count)) {
                card.append(node("small","Measured · "+m.coverage,"cx-coverage"));
            }
            card.onclick=()=>{
                metric.value=m.key;
                render();
                metric.focus({preventScroll:true});
                metric.scrollIntoView({block:"center"});
            };
            cards.append(card);
        }
        get("findings").replaceChildren(...report.notes.map(note=>node("li",note)));
        const totals=get("profiles");
        totals.replaceChildren();
        if (report.profiles.length) totals.append(node("b","Channel totals"));
        for (const m of report.profiles) {
            const entry=node("span",m.title+" · "+m.leader+(m.leaders.length?" ("+m.result+")":"")+(m.partial?" · "+m.coverage:""));
            entry.title=m.gap;
            totals.append(entry);
        }
    }
    function render() {
        const list=sets[mode],valid=list.length>=2;
        get("results").hidden=!valid;
        get("empty").hidden=valid;
        get("empty").textContent=mode==="public"?"Enter at least two handles, or add another channel to the list above.":
            mode==="archive"?"Choose at least two recorded channels. You can also enter public handles or use Studio files.":
            "Open at least two CSV files, one per channel, with Video title and Views.";
        const view=filter(list,{query:query.value,days:Number(period.value),size:Number(size.value)});
        groups=view.groups;
        const windowText=view.start?view.start+" to "+view.latest:period.value!=="0"?"No dated uploads":"All dates";
        get("scope").textContent=[windowText,...groups.map(c=>c.letter+" · "+c.rows.length+" of "+c.matched+" uploads")].join("   /   ");
        window.TrendChat?.update({source:list,channels:groups,rows:[],metric:metric.value,mode,latest:view.latest,
            filters:[mode,query.value,period.value,size.value,metric.value],name:groups.map(c=>c.name).join(" · "),dataset:modes[mode]});
        get("export-status").textContent="";
        report=valid?ChannelInsights.snapshot(groups,{source:modes[mode],mode,query:query.value,
            period:windowText,size:Number(size.value),metric:metric.value}):null;
        syncExport();
        if (valid) {drawInsights();drawTotals();drawPlots();}
    }
    function lock(state) {
        busy=state;
        syncExport();
        for (const el of document.querySelectorAll("#cx .cx-start input:not([type=hidden]), #cx .cx-start select, #cx .cx-start button")) {
            if (state) {
                el.dataset.wasDisabled=String(el.disabled);
                el.disabled=true;
            } else el.disabled=el.dataset.wasDisabled==="true";
        }
    }
    async function add(modeKey,inputs,load) {
        if (busy) return;
        const list=sets[modeKey].slice();
        const errors=[];
        if (inputs.length>limit-list.length) {
            setMessage("Choose up to "+limit+" channels at once. Remove one from this source to make room.");
            return;
        }
        lock(true);
        try {
            // Limit concurrent requests and retain successful lookups when another fails.
            for (let i=0;i<inputs.length;i+=2) {
                setMessage("Loading "+Math.min(inputs.length,i+2)+" of "+inputs.length+"…");
                const results=await Promise.allSettled(inputs.slice(i,i+2).map(load));
                for (const res of results) {
                    if (res.status==="rejected") {errors.push(res.reason.message); continue;}
                    if (list.some(c=>id(c)===id(res.value))) errors.push(res.value.name+" is already in the list.");
                    else list.push(res.value);
                }
            }
        } finally {lock(false);}
        if (list.length>sets[modeKey].length) {
            sets[modeKey]=list;
            if (modeKey==="public") input.value="";
            select(modeKey);
        }
        setMessage(errors.join(" "));
    }
    async function loadHandle(handle) {
        const body=new FormData(lookup);
        body.set("creator",handle);
        const abort=new AbortController();
        const timeout=setTimeout(()=>abort.abort(),30000);
        try {
            const response=await fetch(lookup.action,{method:"POST",mode:"same-origin",body,signal:abort.signal});
            const result=await response.json();
            if (!response.ok || !result.publicChannel || !result.rows?.length)
                throw new Error(result.error||"No public uploads found.");
            return result;
        } catch (e) {
            throw new Error(handle+" · "+(e.name==="AbortError"?"Request timed out.":e.message));
        } finally {clearTimeout(timeout);}
    }
    lookup.onsubmit=async e=>{
        e.preventDefault();
        const items=[...new Set(input.value.split(/[,;\s]+/).filter(Boolean))];
        if (!items.length) {setMessage("Enter a YouTube handle.");return;}
        await add("public",items,loadHandle);
    };
    get("open").onclick=()=>get("file").click();
    get("file").onchange=async e=>{
        const files=Array.from(e.target.files);
        e.target.value="";
        await add("csv",files,async file=>{
            if (file.size>8*1024*1024) throw new Error(file.name+" exceeds 8 MB.");
            const imported=importCSV(await file.text());
            if (imported.daily) throw new Error(file.name+" contains daily data. Select a video table.");
            return {...imported,name:file.name};
        });
    };
    get("pick").onclick=()=>{
        const c=samples.find(entry=>entry.name===get("select").value);
        if (c && sets.archive.length<limit && !sets.archive.includes(c)) {
            sets.archive.push(c);
            updateList();
        }
    };
    for (const key of Object.keys(sets)) get(key).onclick=()=>select(key);
    get("clear").onclick=()=>{sets[mode]=[];setMessage("");updateList();};
    get("reset").onclick=reset;
    period.onchange=size.onchange=metric.onchange=query.oninput=render;
    get("order").onchange=drawVideos;
    select(mode);
})();
