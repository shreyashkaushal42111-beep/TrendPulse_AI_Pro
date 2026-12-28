"use strict";
(()=>{
    const {filter,measure,limit,id,label,crossFilter,selectChannel,weekdays,dayOf,byWeekday}=ChannelData;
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
    const samples=JSON.parse(get("records").textContent);
    const params=new URLSearchParams(location.search);
    const seed=samples.find(c=>c.name===params.get("archive"));
    const sets={public:[],archive:seed?[seed]:[],csv:[]};
    const modes={public:"YouTube public uploads",archive:"India archive",csv:"Private Studio files"};
    let mode=seed?"archive":"public";
    let saved=[];
    try {saved=ChannelLibrary.read(localStorage.getItem(ChannelLibrary.key));} catch { /* Storage is optional. */ }
    let groups=[],busy=false,report=null,exporting=false;
    let selection={letters:[]},base=[],scope,sample;
    const query=get("filter"),size=get("size"),period=get("period"),metric=get("metric"),input=get("input");
    const lookup=get("lookup");
    if (params.get("handle")) input.value=params.get("handle").slice(0,300);
    const second=get("second");
    const setMessage=message=>get("message").textContent=message;
    const picker=ChannelPicker.mount(lookup,[input,second],{
        alreadyAdded:url=>sets.public.some(c=>c.publicChannel?.url===url),
        recorded:()=>samples.map(c=>({
            name:c.name,count:c.rows.length,
            open:sets.public.length || (input.value && second.value)?null:()=>addRecorded(c)
        })),
        onEdit:field=>{setMessage("");updateInputErrors(field);},
        onPick:field=>{
            setMessage("");
            updateInputErrors(field);
            if (!sets.public.length && field===input && !picker.values(second)?.length) second.focus();
            else if (!input.value) input.focus();
            else get("add").focus();
        }
    });
    const showChannels=SavedChannels.mount(get("start"),item=>{
        if (busy) return;
        if (item.mode==="archive") {
            const channel=samples.find(c=>c.name===item.ref);
            if (!channel) setMessage("This channel has left the archive. Try searching YouTube.");
            else if (sets.archive.some(c=>id(c)===id(channel))) setMessage("This channel is already in your comparison.");
            else if (sets.archive.length>=limit) setMessage("Remove a channel before adding another.");
            else addRecorded(channel);
            return;
        }
        const fields=sets.public.length?[input]:[input,second];
        if (sets.public.some(c=>c.publicChannel.url.endsWith("/"+item.ref)) ||
            fields.some(field=>picker.values(field)?.some(v=>[item.ref,"https://www.youtube.com/channel/"+item.ref,item.handle].includes(v)))) {
            setMessage("This channel is already selected.");
            return;
        }
        if (sets.public.length>=limit) {setMessage("Remove a channel before adding another.");return;}
        const target=fields.find(field=>!field.value.trim());
        if (!target) {setMessage("Clear a channel field before selecting another.");return;}
        picker.useSaved(target,item);
    });
    const titles={public:"Choose a result for each name, or paste multiple @handles separated by commas.",
        archive:"Choose channels recorded on YouTube India. Each includes up to 20 recent uploads.",
          csv:"Open one video table per channel with Video title and Views. Include Content type, Engaged views and Estimated revenue or RPM for Shorts and earnings. Files stay in this tab. Maximum 8 MB and 20,000 rows each."};
    function select(next) {
        picker.close();
        mode=next;
        setMessage("");
        for (const key of Object.keys(sets)) get(key).setAttribute("aria-pressed",String(key===mode));
        get("picker").hidden=mode!=="archive";
        get("upload").hidden=mode!=="csv";
        lookup.hidden=mode!=="public";
        get("saved-note").textContent="";
        get("source").textContent=titles[mode];
        get("full").hidden=mode!=="csv";
        updateList();
    }
    function edit(open) {
        if (!open) picker.close();
        get("start").hidden=!open;
        get("edit").textContent=open?"Done":"Change channels";
        get("edit").setAttribute("aria-expanded",String(open));
    }
    get("edit").onclick=()=>edit(get("start").hidden);
    function addRecorded(c) {
        if (busy || !c || sets.archive.length>=limit || sets.archive.some(item=>id(c)===id(item))) return;
        sets.archive.push(c);
        select("archive");
    }
    get("browse").onclick=()=>{select("archive");get("select").focus();};
    function updateList() {
        const list=sets[mode];
        FieldErrors.show(lookup,new Map());
        get("clear").hidden=!list.length;
        get("edit").hidden=list.length<2;
        edit(list.length<2);
        get("second-label").hidden=sets.public.length>0;
        get("first-label").textContent=sets.public.length?"Add another channel":"First channel";
        get("add").textContent=sets.public.length?"Add channel":"Compare →";
        get("add").disabled=sets.public.length>=limit;
        updateRequired();
        showSaved();
        showChannels(mode);
        get("chips").replaceChildren();
        for (const c of filter(list,{size:20}).groups) {
            const chip=node("div","","cx-chip");
            chip.style.setProperty("--channel",c.color);
            const identity=c.publicChannel?.handle || c.publicChannel?.url.split("/").at(-1);
            const title=node("span",identity?c.name+" · "+identity:c.name);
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
        if (!available.length) get("select").add(new Option("No other recorded channels",""));
        const quick=mode==="archive"?samples.filter(c=>!selected.has(id(c))):[];
        get("recent").hidden=list.length>=2 || !quick.length;
        get("recorded").replaceChildren(...quick.slice(0,4).map(c=>{
            const b=node("button"), info=node("span");
            b.type="button";
            info.append(node("b",c.name),node("small",c.rows.length+" recorded video"+(c.rows.length===1?"":"s")));
            b.append(node("span",Array.from(c.name)[0].toUpperCase(),"quick-icon"),info,node("i","+"));
            b.title="Add "+c.name+" from the India archive";
            b.onclick=()=>addRecorded(c);
            return b;
        }));
        get("open").disabled=list.length>=limit;
        const fields=Object.keys(labels).filter(k=>list.some(c=>c.rows.some(r=>Number.isFinite(value(r,k)))));
        get("format").replaceChildren(...CreatorData.formatOptions(list.flatMap(c=>c.rows),mode==="csv"));
        get("format").hidden=get("format").options.length<2;
        metric.replaceChildren(...fields.map(k=>new Option(labels[k],k)));
        if (!fields.length) metric.add(new Option("Views","views"));
        reset();
    }
    function writeGroups(groups,message) {
        try {
            localStorage.setItem(ChannelLibrary.key,JSON.stringify(groups));
            saved=groups;
            showSaved();
            get("saved-note").textContent=message;
        } catch {
            get("saved-note").textContent="This browser blocked saving. You can still download the PDF.";
        }
    }
    function showSaved() {
        const candidate=ChannelLibrary.group(mode,sets[mode]);
        const exists=candidate && saved.some(g=>ChannelLibrary.same(g,candidate));
        const save=get("save");
        save.hidden=!candidate;
        save.disabled=!!exists;
        save.textContent=exists?"Group saved ✓":"Save group";
        save.title="Save these channels on this device. Video data and chat are not saved.";
        save.onclick=()=>{
            if (!candidate || exists) return;
            if (saved.length>=8) {
                get("saved-note").textContent="You have 8 groups. Remove one to save another.";
                return;
            }
            writeGroups([candidate,...saved],"Saved on this device.");
        };
        get("saved").hidden=!saved.length;
        get("groups").replaceChildren(...saved.map(group=>{
            const row=node("div");
            const name=group.members.map(m=>m.name).join(" + ");
            const open=node("button",name);
            open.type="button";
            open.append(node("small",group.mode==="public"?"Refresh from YouTube":"Open from India archive"));
            open.onclick=async ()=>{
                if (busy) return;
                get("saved").open=false;
                if (group.mode==="public") {
                    await add("public",group.members.map(m=>m.ref),loadHandle,true);
                    return;
                }
                const matches=group.members.map(m=>samples.find(c=>c.name===m.ref));
                if (!matches.every(Boolean)) {
                    setMessage("This group includes a channel outside the current archive. Try its YouTube handle.");
                    return;
                }
                sets.archive=matches;
                select("archive");
            };
            const remove=node("button","Remove");
            remove.type="button";
            remove.setAttribute("aria-label","Remove saved group "+name);
            remove.onclick=()=>writeGroups(saved.filter(g=>g!==group),"Group removed.");
            row.append(open,remove);
            return row;
        }));
    }
    function reset() {
        selection={letters:[]};
        sample=null;
        period.value="0";
        query.value="";
        get("format").value="";
        size.value=mode==="csv"?"0":"20";
        metric.selectedIndex=0;
        get("order").value="top";
        render();
    }
    // Redrawing a smaller sample can move the chart as the cards above it shrink.
    // Anchor the interaction and return keyboard focus to the same chart mark.
    function change(next,control) {
        const key=control?.dataset.mark;
        const before=control?.getBoundingClientRect().top;
        const sticky=control?.closest(".cx-focusbar");
        selection=next;
        render();
        const replacement=key && document.querySelector('#cx [data-mark="'+key+'"]');
        if (replacement) {
            const dy=replacement.getBoundingClientRect().top-before;
            if (dy && !sticky) window.scrollBy(0,dy);
            replacement.focus({preventScroll:true});
        } else if (control) get("switches").firstElementChild?.focus({preventScroll:true});
    }
    function choose(c,origin,event,control) {
        const additive=origin==="switches" || event.ctrlKey || event.metaKey || event.shiftKey;
        const next=selectChannel(selection,c.letter,origin,additive);
        change(next.letters.length===base.length?{letters:[],weekday:selection.weekday}:next,control);
    }
    function focusRows(letter,rows,caption,origin,control) {
        const old=selection.detail;
        const same=old?.letter===letter && old.rows.length===rows.length && old.rows.every((r,i)=>r===rows[i]);
        change({...selection,detail:same?null:{letter,rows,caption,origin}},control);
    }
    function fromChat(point) {
        if (point.rows?.length) focusRows(point.letter,point.rows,point.label,"chat");
        else change({letters:[point.letter],origin:"chat",weekday:selection.weekday});
        get("insights-title").focus({preventScroll:true});
        get("insights").scrollIntoView({block:"start"});
    }
    get("release").onclick=e=>change({...selection,detail:null},e.currentTarget);
    get("weekday").onclick=e=>change({letters:selection.letters},e.currentTarget);
    get("unfocus").onclick=e=>change({letters:[]},e.currentTarget);
    function drawSelection() {
        const active=!!(selection.letters.length || selection.detail || selection.weekday!=null);
        get("weekday").hidden=selection.weekday==null;
        get("weekday").textContent=selection.weekday==null?"":"×  "+weekdays[selection.weekday];
        const row=get("switches");
        row.replaceChildren();
        for (const c of base) {
            const button=node("button",c.letter);
            button.type="button";
            button.style.setProperty("--channel",c.color);
            button.title=label(c);
            button.dataset.mark="switch-"+c.letter;
            button.setAttribute("aria-label","Filter by "+label(c));
            button.setAttribute("aria-pressed",String(groups.some(g=>g.letter===c.letter)));
            button.onclick=e=>choose(c,"switches",e,button);
            row.append(button);
        }
        get("focusbar").dataset.active=String(active);
        get("unfocus").hidden=get("jump").hidden=!active;
        const detail=selection.detail;
        const release=get("release");
        release.hidden=!detail;
        release.textContent=detail?"×  "+detail.caption:"";
        release.title=detail?"Clear upload filter · "+detail.caption:"";
        const count=groups.reduce((n,c)=>n+c.rows.length,0);
        const status=groups.length===1?label(groups[0]).slice(0,45):groups.length+" channels";
        const amount=groups.length===1?measure(groups[0].rows,metric.value).amount:null;
        const metricValue=amount===null?"":" · "+(count>1?"Avg. ":"")+labels[metric.value]+" "+format(amount,metric.value);
        get("focus-label").textContent=active?status+" · "+count+(count===1?" upload":" uploads")+metricValue:
            "Select a bar, line or point to filter this dashboard.";
    }
    function sourceGroups(origin) {
        return !selection.detail && selection.origin===origin?base:groups;
    }
    function drawCalendar(unfiltered) {
        const week=get("week");
        week.replaceChildren();
        const columns=weekdays.map(()=>[]);
        const keys=node("div","","cx-day-key");
        keys.append(node("span","Channel"));
        week.append(keys);
        for (const c of groups) {
            const source=selection.detail?c:unfiltered.find(other=>other.letter===c.letter);
            const counts=weekdays.map(()=>0);
            for (const row of source.rows) {
                const index=dayOf(row);
                if (index>=0) counts[index]++;
            }
            counts.forEach((count,i)=>columns[i].push(count));
            const key=node("b",label(c));
            key.style.color=c.color;
            key.title=label(c);
            keys.append(key);
        }
        const max=Math.max(...columns.flat());
        get("calendar").hidden=!max && selection.weekday==null;
        if (get("calendar").hidden) return;
        get("calendar-scale").textContent="0 to "+max+" uploads";
        weekdays.forEach((day,i)=>{
            const button=node("button");
            button.type="button";
            button.dataset.mark="weekday-"+i;
            const selected=selection.weekday===i;
            button.setAttribute("aria-pressed",String(selected));
            button.disabled=!selected && !columns[i].some(Boolean);
            button.append(node("span",day.slice(0,3)));
            button.title=day+" · "+groups.map((c,j)=>label(c)+" ("+columns[i][j]+")").join(" / ");
            button.setAttribute("aria-label",button.title);
            columns[i].forEach(count=>{
                const cell=node("b",String(count));
                cell.style.setProperty("--weight",count?String(0.22+0.78*count/max):"0");
                button.append(cell);
            });
            button.onclick=()=>change({letters:selection.letters,weekday:selected?undefined:i},button);
            week.append(button);
        });
    }
    function drawBars(parent,items,key,origin) {
        const max=Math.max(0,...items.map(p=>p.amount??0));
        const min=Math.min(0,...items.map(p=>p.amount??0));
        const span=max-min||1;
        for (const p of items) {
            const block=node("div","","cx-bar");
            const caption=node("span","","cx-row");
            const amount=Number.isFinite(p.amount)?format(p.amount,key):"—";
            caption.append(node("span",label(p.c)),node("strong",amount));
            const track=node("span","","cx-track"),fill=node("i");
            if (Number.isFinite(p.amount)) {
                fill.style.left=100*(Math.min(0,p.amount)-min)/span+"%";
                fill.style.width=100*Math.abs(p.amount)/span+"%";
                fill.style.background=p.c.color;
                track.append(fill);
            }
            const chosen=groups.some(c=>c.letter===p.c.letter);
            block.dataset.muted=String(!chosen);
            block.style.setProperty("--channel",p.c.color);
            const button=node("button");
            button.type="button";
            button.dataset.mark=origin+"-"+p.c.letter;
            button.setAttribute("aria-pressed",String(chosen && !!selection.letters.length && !selection.detail));
            button.title="Filter by "+label(p.c)+" · "+amount;
            button.setAttribute("aria-label",button.title);
            button.onclick=e=>choose(p.c,origin,e,button);
            if (p.c.publicChannel?.url && origin==="subscribers") {
                const profile=link("↗",p.c.publicChannel.url);
                profile.setAttribute("aria-label","Open "+p.c.name+" on YouTube");
                block.append(profile);
            }
            button.append(caption,track);
            if (p.note) button.append(node("small",p.note));
            block.append(button);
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
            drawBars(panel,sourceGroups(key).map(c=>({c,amount:c.publicChannel[key]})),key,key);
            totals.append(panel);
        }
    }
    function drawPlots() {
        const key=metric.value;
        get("bar-title").textContent="Average "+labels[key].toLowerCase();
        get("bar-note").textContent=key==="rate"?"Mean of measured rates per video.":"Per upload with a reported count.";
        const bars=get("bars");
        bars.replaceChildren();
        drawBars(bars,sourceGroups("averages").map(c=>{
            const {count,amount}=measure(c.rows,key);
            return {c,amount,note:count+" of "+c.rows.length+" measured"};
        }),key,"averages");
        drawLines(key);
        drawVideos();
    }
    function drawLines(key) {
        const chart=get("lines"), read=get("read");
        chart.replaceChildren();
        chart.onmouseleave=null;
        read.replaceChildren();
        get("line-title").textContent=labels[key]+" by upload";
        const inLine=selection.detail?.origin==="lines";
        const context=inLine?scope.channels:sourceGroups("lines");
        const series=context.map(c=>({c,rows:c.rows.slice(0,20).reverse()}));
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
            for (const dot of dots) dot.dataset.preview=String(dot===btn);
            read.replaceChildren(node("b",label(c)+" · "+format(v,key)+" "+labels[key]+(r.date?" · "+r.date:"")),link(r.title,r.url));
            VideoLinks.append(read,r);
            read.firstChild.style.color=c.color;
        }
        let firstSeriesEnd,activePoint;
        for (const {c,rows} of series) {
            const chosen=groups.some(g=>g.letter===c.letter);
            const start=dots.length;
            let previous=null;
            rows.forEach((r,i)=>{
                const amount=value(r,key);
                if (!Number.isFinite(amount)) {previous=null;return;}
                const left=x(n-rows.length+i),top=y(amount);
                if (previous) {
                    const line=svg("line");
                    for (const [k,v] of Object.entries({x1:previous.left*6,y1:previous.top,x2:left*6,y2:top,stroke:c.color}))
                        line.setAttribute(k,String(v));
                    line.dataset.muted=String(!chosen || inLine);
                    line.onclick=e=>choose(c,"lines",e);
                    graph.append(line);
                }
                previous={left,top};
                const dot=node("button");
                dot.type="button";
                dot.style.left=left+"%";
                dot.style.top=top+"%";
                dot.style.background=c.color;
                dot.title=label(c)+" · "+r.title+" · "+format(amount,key)+" "+labels[key];
                const picked=inLine && selection.detail.letter===c.letter && selection.detail.rows.includes(r);
                dot.dataset.muted=String(!chosen || (inLine && !picked));
                dot.dataset.mark="point-"+c.letter+"-"+i;
                dot.setAttribute("aria-label","Filter by "+dot.title);
                dot.setAttribute("aria-pressed",String(picked));
                dot.onmouseenter=dot.onfocus=()=>highlight(dot,c,r,amount);
                dot.onclick=()=>focusRows(c.letter,[r],r.title,"lines",dot);
                dot.onkeydown=e=>{
                    if (!["ArrowLeft","ArrowRight"].includes(e.key)) return;
                    e.preventDefault();
                    dots[dots.indexOf(dot)+(e.key==="ArrowRight"?1:-1)]?.focus({preventScroll:true});
                };
                if (picked) activePoint=dot;
                dots.push(dot);
                chart.append(dot);
            });
            if (!firstSeriesEnd && chosen && dots.length>start) firstSeriesEnd=dots.at(-1);
        }
        (activePoint||firstSeriesEnd||dots[0]).onfocus();
        chart.onmouseleave=()=>activePoint?.onfocus();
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
                VideoLinks.append(row,r);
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
        const single=groups.length===1;
        get("insights-title").textContent=single?"AI insights · "+groups[0].name:"AI comparison insights";
        get("summary").textContent=single?(groups[0].rows.length===1?"Metrics for this upload.":"Averages for the selected uploads.")+
            " Select a card to see its chart.":"See who leads on each measure. Select a card to see the videos behind it.";
        get("method").hidden=single;
        const cards=get("highlights");
        cards.replaceChildren();
        cards.hidden=!report.canExport;
        for (const m of report.metrics) {
            const card=node("button","","cx-highlight");
            card.type="button";
            card.setAttribute("aria-pressed",String(metric.value===m.key));
            card.title="Measured uploads · "+m.coverage;
            if (m.leaders.length===1) card.style.setProperty("--channel",m.leaders[0].c.color);
            const gap=m.gap.replace(" pp over "," percentage points ahead of ").replace(" over "," more than ");
            const compact=n=>new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:2}).format(n);
            const winner=m.leaders[0] || (single?m.entries[0]:null);
            const large=m.key!=="rate" && winner?.amount>=10000;
            card.append(node("small",m.title),node("strong",large?compact(winner.amount):m.result),node("b",m.leader));
            card.title=m.result+" · "+gap+" · "+m.coverage;
            if (!single && m.entries.every(e=>e.amount===null || e.amount>=0)) {
                const plot=node("span","","cx-mini");
                const max=Math.max(...m.entries.map(e=>e.amount||0))||1;
                for (const entry of m.entries) {
                    const row=node("span","","cx-mini-row"),track=node("span","","cx-mini-track");
                    row.style.setProperty("--ink",entry.c.color);
                    row.title=label(entry.c)+" · "+entry.display;
                    const fill=node("i");
                    fill.style.width=100*(entry.amount||0)/max+"%";
                    track.append(fill);
                    const value=m.key!=="rate" && entry.amount>=10000?compact(entry.amount):entry.display;
                    row.append(node("span",entry.c.letter),track,node("span",value));
                    plot.append(row);
                }
                card.append(plot);
            } else card.append(node("small",gap));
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
        get("findings").replaceChildren(...report.notes.map((note,i)=>{
            const item=node("li",note);
            VideoLinks.append(item,report.noteVideos[i],true);
            return item;
        }));
        const totals=get("profiles");
        totals.replaceChildren();
        if (report.profiles.length) totals.append(node("b","Channel totals"));
        for (const m of report.profiles) {
            const entry=node("span",m.title+" · "+(single?m.result:m.leader+(m.leaders.length?" ("+m.result+")":"")+(m.partial?" · "+m.coverage:"")));
            entry.title=m.gap;
            totals.append(entry);
        }
    }
    function render() {
        const list=sets[mode],valid=list.length>=2;
        get("results").hidden=!valid;
        get("empty").hidden=valid || !list.length;
        get("empty").textContent=mode==="public"?"Add one more YouTube channel to see the comparison.":
            mode==="archive"?"Choose one more channel from the India archive.":"Open another video table to compare channels.";
        // Chart clicks reuse the sorted, manually filtered sample, including large Studio files.
        const formatFilter=get("format").value;
        const view=sample??=filter(list,{query:query.value,days:Number(period.value),size:Number(size.value),format:formatFilter});
        base=byWeekday(view.groups,selection.weekday);
        scope=crossFilter(base,selection);
        groups=scope.groups;
        if (selection.detail && !scope.parent) selection.detail=null;
        const detail=selection.detail;
        const subject=detail?(groups[0].rows.length===1?"Upload · "+groups[0].rows[0].title:"Chart · "+detail.caption):
            selection.letters.length?"Channels · "+groups.map(c=>c.letter).join(", "):"";
        const focus=[formatFilter==="tag"?"#Shorts in title":formatFilter,weekdays[selection.weekday],subject].filter(Boolean).join(" / ");
        drawEarnings(valid);
        get("ask").disabled=!valid || !groups.some(c=>c.rows.length>0);
        const windowText=view.start?view.start+" to "+view.latest:period.value!=="0"?"No dated uploads":"All dates";
        get("scope").textContent=[windowText,formatFilter==="tag"?"Title tag only · format unverified":formatFilter,...groups.map(c=>c.letter+" · "+c.rows.length+" of "+c.matched+" uploads")].filter(Boolean).join("   /   ");
        const latest=groups.reduce((date,c)=>c.rows[0]?.date>date?c.rows[0].date:date,"");
        window.TrendChat?.update({source:list,channels:groups,rows:[],metric:metric.value,mode,latest:latest||view.latest,
            selectPoint:fromChat,spread:Number(get("spread").value),filters:[mode,query.value,period.value,size.value,metric.value,focus,get("spread").value],
            name:groups.map(c=>c.name).join(" · "),dataset:focus||modes[mode]});
        get("export-status").textContent="";
        report=valid?ChannelInsights.snapshot(groups,{source:modes[mode],mode,query:query.value,
            period:windowText,size:Number(size.value),metric:metric.value,focus,parent:scope.parent}):null;
        syncExport();
        if (valid) {drawSelection();drawInsights();drawTotals();drawPlots();drawCalendar(view.groups);}
    }
    function drawEarnings(valid) {
        const box=get("earnings");
        const show=valid && mode==="csv" && sets.csv.some(c=>c.rows.some(r=>Number.isFinite(r.revenue)||Number.isFinite(r.rpm)));
        box.hidden=!show;
        get("amounts").replaceChildren();
        if (!show) return;
        for (const channel of groups) {
            const report=Earnings.report(channel,channel.rows,{spread:Number(get("spread").value)});
            const amount=data=>Earnings.range(data,channel.currency);
            const entry=node("div");
            entry.style.setProperty("--channel",channel.color);
            entry.append(node("strong",label(channel)),node("b",(report.missing?"Partial · ":"")+amount(report)+" "+(channel.currency||"(currency unspecified)")));
            entry.append(node("small",[report.reported+" reported", (report.count-report.reported)+" via RPM",report.missing+" missing"].join(" · ")));
            for (const g of report.groups)
                entry.append(node("span",g.format+" · "+amount(g)+" ("+g.count+"/"+g.size+")"));
            get("amounts").append(entry);
        }
    }
    function lock(state) {
        busy=state;
        syncExport();
        for (const el of document.querySelectorAll("#cx .cx-start input:not([type=hidden]), #cx .cx-start select, #cx .cx-start button, #cx-manage button, #cx-recent button, #cx-edit")) {
            if (state) {
                el.dataset.wasDisabled=String(el.disabled);
                el.disabled=true;
            } else el.disabled=el.dataset.wasDisabled==="true";
        }
    }
    async function add(modeKey,inputs,load,replace=false) {
        if (busy) return;
        const list=replace?[]:sets[modeKey].slice();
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
        if (replace ? list.length>=2 : list.length>sets[modeKey].length) {
            sets[modeKey]=list;
            if (modeKey==="public") picker.clear();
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
    function inputState() {
        const adding=sets.public.length>0;
        const fields=adding?[input]:[input,second];
        const unresolved=fields.find(field=>!picker.values(field));
        const items=[...new Set(fields.flatMap(field=>picker.values(field)||[]))];
        const errors=new Map();
        if (items.length<(adding?1:2)) {
            for (const field of fields) {
                if (!field.value.trim()) errors.set(field,adding?"Enter a channel to add.":
                    field===input?"Enter the first channel.":"Enter a second channel.");
            }
            if (!unresolved && !errors.size) errors.set(second,"Choose a different channel.");
        }
        return {items,errors,unresolved};
    }
    function updateRequired() {
        // Two distinct handles in either box satisfy the entire comparison.
        const adding=sets.public.length>0;
        const hasPair=field=>new Set(picker.values(field)||[]).size>=2;
        FieldErrors.markRequired(input,sets.public.length<limit && (adding || !hasPair(second)));
        FieldErrors.markRequired(second,!adding && !hasPair(input));
    }
    function updateInputErrors(field) {
        updateRequired();
        const {errors}=inputState();
        for (const box of [input,second]) {
            if (box===field || box.hasAttribute("aria-invalid")) FieldErrors.set(box,errors.get(box));
        }
    }
    lookup.onsubmit=async e=>{
        e.preventDefault();
        setMessage("");
        const {items,errors,unresolved}=inputState();
        if (unresolved) {
            errors.set(unresolved,"Choose a channel from the search results.");
            FieldErrors.show(lookup,errors);
            picker.find(unresolved);
            return;
        }
        picker.close();
        if (!FieldErrors.show(lookup,errors,true)) return;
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
    get("pick").onclick=()=>addRecorded(samples.find(c=>c.name===get("select").value));
    for (const key of Object.keys(sets)) get(key).onclick=()=>select(key);
    get("clear").onclick=()=>{
        sets[mode]=[];
        if (mode==="public") picker.clear();
        setMessage("");
        get("saved-note").textContent="";
        updateList();
    };
    get("reset").onclick=reset;
    get("ask").onclick=()=>{
        const toggle=document.getElementById("ask-toggle");
        if (toggle.getAttribute("aria-expanded")!=="true") toggle.click();
        document.getElementById("ask-input").focus({preventScroll:true});
        document.getElementById("ask").scrollIntoView({block:"center"});
    };
    get("format").onchange=period.onchange=size.onchange=query.oninput=()=>{
        sample=null;
        selection.detail=null;
        render();
    };
    get("spread").onchange=metric.onchange=render;
    get("order").onchange=drawVideos;
    select(mode);
})();
