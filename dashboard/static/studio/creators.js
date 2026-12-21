"use strict";
(() => {
    const {labels, value, summary, ranking, rate, peers, titleSignal, selectRows, importCSV, csv} = CreatorData;
    const get = id => document.getElementById("cr-"+id);
    const create = (tag,text="",cls="") => {
        const element = document.createElement(tag);
        element.textContent = text;
        if (cls) element.className = cls;
        return element;
    };
    const valid = Number.isFinite;
    const compact = new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});
    const full = new Intl.NumberFormat("en",{maximumFractionDigits:2});
    const fmt = (n,k,short=false) => !valid(n) ? "—" : k==="rate" ? n.toFixed(2)+"%" :
        (short ? compact : full).format(n);
    const clip = (s,len=68) => s.length>len ? s.slice(0,len-1)+"…" : s;
    const date = input => input ? new Date(input.slice(0,10)+"T00:00:00Z")
        .toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}) : "Undated";
    const stamp = input => date(input)+" · "+input.slice(11,16)+" IST";
    const original = {
        rows: JSON.parse(get("source").textContent),
        name: JSON.parse(get("channel").textContent),
        daily:false
    };
    let source=original, active="views", selected=null, page=0, fields=[], selection=[], visible=[], point=0;
    let lookupId=0;
    const pageSize=5;
    const units = count => source.daily ? (count===1?"day":"days") : (count===1?"video":"videos");
    const description = r => source.daily ? date(r.date) : r.title;
    const filter=get("filter"), period=get("period"), picker=get("picker"), modal=get("import");

    function useSource(next) {
        lookupId++;
        get("fetch").disabled=false;
        get("feedback").textContent="";
        source=next;
        const archive = source===original;
        const jump=get("compare");
        if (jump) {
            const compare=new URL(jump.href);
            compare.search="";
            if (source.publicChannel) compare.searchParams.set("handle",source.publicChannel.handle || source.publicChannel.url);
            else if (source.demo) compare.searchParams.set("demo","1");
            else if (archive && source.name) compare.searchParams.set("archive",source.name);
            jump.href=compare.href;
        }
        get("name").textContent=source.name || "Choose a channel";
        picker.querySelector(".cr-avatar").textContent=Array.from(source.name)[0]?.toUpperCase() || "▶";
        get("back").hidden=archive;
        filter.hidden=source.daily;
        get("save").hidden=!!source.publicChannel;
        get("advice-title").textContent=source.publicChannel?"Video details":"✧ Channel insights";
        fields=source.publicChannel ? ["views","likes","comments"] :
            Object.keys(labels).filter(k=>source.rows.some(r=>valid(value(r,k))));
        period.disabled=!source.rows.some(r=>r.date);
        get("reset").click();
    }

    function renderCards() {
        const cards=get("kpis");
        cards.replaceChildren();
        for (const k of fields) {
            const stat=source.publicChannel ? {amount:value(visible[0],k),count:1} : summary(visible,k);
            const button=create("button","","cr-stat");
            button.setAttribute("aria-pressed",String(active===k));
            button.setAttribute("aria-label","Chart "+labels[k]);
            button.title=labels[k]+" · "+fmt(stat.amount,k)+" · "+(source.publicChannel ? visible[0].title :
                stat.count+" of "+visible.length+" measured");
            const label=create("span",labels[k]);
            const small=create("small",source.publicChannel ? (selected?"Selected video":"Latest matching video") :
                stat.count<visible.length ? stat.count+" of "+visible.length+" measured" : active===k ? "Charted" : "View chart");
            button.append(label,create("strong",fmt(stat.amount,k,true)),small);
            button.onclick=()=>{
                active=k;
                page=0;
                render();
                cards.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
            };
            cards.append(button);
        }
    }

    function renderRing() {
        const target=get("ring");
        target.replaceChildren();
        if (source.publicChannel) {
            const info=source.publicChannel;
            get("ring-title").textContent="Channel totals";
            if (info.handle || info.created)
                target.append(create("small",[info.handle,info.created?"Joined "+date(info.created):""].filter(Boolean).join(" · "),"cr-muted"));
            for (const [label,total] of [["Subscribers",info.subscribers],["Channel views",info.views],["Public videos",info.videos]]) {
                const row=create("div","","cr-total");
                const figure=create("b",fmt(total,"views",true));
                figure.title=fmt(total,"views");
                row.append(create("span",label),figure);
                target.append(row);
            }
            const channel=create("a","Open channel on YouTube ↗");
            channel.href=info.url;
            target.append(create("p","YouTube · "+stamp(info.observed),"cr-muted"),channel);
            return;
        }
        const complete=visible.filter(r=>valid(rate(r)));
        let parts=[], label="", center="", note="";
        if (complete.length) {
            const likes=summary(complete,"likes").amount, comments=summary(complete,"comments").amount;
            label="Interaction mix";
            center="interactions";
            parts=[["Likes",likes],["Comments",comments]];
            note=fmt(summary(complete,"rate").amount,"rate")+" interaction rate · "+complete.length+" of "+visible.length+" "+units(visible.length)+" measured";
        } else {
            const items=ranking(visible,"views");
            const rest=items.slice(2);
            label="Share of views";
            center="views";
            parts=items.slice(0,2).map(r=>[description(r),r.views]);
            if (rest.length) parts.push(["Other "+units(rest.length),summary(rest,"views").amount]);
            note="Add Likes and Comments to see the interaction mix.";
        }
        get("ring-title").textContent=label;
        const total=parts.reduce((s,p)=>s+p[1],0);
        if (total<=0) {
            target.append(create("p","No measurable "+center+" in this selection.","cr-muted"));
            return;
        }
        const colors=["#b399ff","#58e3ca","#f4b16e"];
        const circle=create("div","","cr-donut");
        circle.setAttribute("aria-hidden","true");
        const centerBox=create("div");
        centerBox.append(create("strong",compact.format(total)),create("small",center));
        circle.append(centerBox);
        let start=0;
        const gradients=[];
        target.append(circle);
        parts.forEach(([name,n],i)=>{
            const end=start+360*n/total;
            gradients.push(colors[i]+" "+start+"deg "+end+"deg");
            start=end;
            const legend=create("div","","cr-legend");
            const dot=create("i");
            dot.style.background=colors[i];
            const key=create("span",name);
            key.title=name;
            legend.append(dot,key,create("b",full.format(n)),create("span",(100*n/total).toFixed(1)+"%"));
            target.append(legend);
        });
        circle.style.background="conic-gradient("+gradients.join(",")+")";
        target.append(create("small",note,"cr-muted"));
    }

    // Keep the timeline legible without dropping rows from the totals.
    function chartData() {
        const single=visible.length===1 ? visible[0] : null;
        if (single && single.history.length) {
            const captures=single.history.filter(sample=>valid(value(sample,active)));
            const reference = single.reference?.[active];
            if (captures.length===1 && reference && valid(value(single,active))) return {
                title:labels[active]+" vs list median", line:false,
                note:"One observation · "+stamp(single.observed)+" · "+reference.n+" videos with data",
                points:[
                    {text:"Median across the same India list",short:"List median",amount:reference.median},
                    {text:single.title,short:"This video",amount:value(single,active)}
                ]
            };
            if (captures.length) return {
                title:labels[active]+" by capture", line:true,
                note:"Recorded snapshots · "+clip(single.title),
                points:captures.map(r=>({text:stamp(r.time),short:r.time.slice(5,10),amount:value(r,active)}))
            };
        }
        const records=visible.filter(r=>valid(value(r,active)));
        const dated=records.every(r=>r.date);
        if (dated) records.sort((a,b)=>a.date.localeCompare(b.date));
        const size=Math.max(1,Math.ceil(records.length/24));
        const points=[];
        for (let i=0;i<records.length;i+=size) {
            const batch=records.slice(i,i+size), first=batch[0], last=batch.at(-1);
            const range=dated ? date(first.date)+(last.date!==first.date?" – "+date(last.date):"")
                : "Rows "+(i+1)+"–"+(i+batch.length);
            const text=batch.length>1 ? range+" · "+batch.length+" "+units(batch.length)
                : (dated && !source.daily ? date(first.date)+" · " : "")+description(first);
            points.push({text,short:dated ? date(first.date).split(" ").slice(0,2).join(" ") : "#"+(i+1),
                         amount:summary(batch,active).amount,
                         row:batch.length===1 && size===1 && records.length>1 ? first : null});
        }
        const title=labels[active]+(source.daily ? " by date" : " by video");
        const note=dated ? source.daily ? "Daily totals in date order" : "Video totals in publication order" : "Video totals in source order";
        return {title,line:false,points,note:note+(size>1?" · Groups of up to "+size:"")+" · Select a bar for details"};
    }

    function renderChart() {
        const {points,title,line,note}=chartData(), chart=get("plot");
        get("chart-title").textContent=title;
        get("chart-note").textContent=points.length ? note : "No recorded values for this metric.";
        get("clear").hidden=!selected;
        get("clear").textContent=source.daily?"All days ×":"All videos ×";
        chart.replaceChildren();
        get("reading").replaceChildren();
        get("next").disabled=get("prev").disabled=true;
        if (!points.length) return;
        const low=Math.min(0,...points.map(p=>p.amount));
        const high=Math.max(0,...points.map(p=>p.amount));
        const span=high-low || 1;
        const height=n=>100*(n-low)/span;
        const x=i=>100*(i+.5)/points.length;
        const y=n=>100-height(n);
        const axis=(n,pct)=>{
            const label=create("span",fmt(n,active,true),"cr-scale");
            label.style.bottom=pct+"%";
            chart.append(label);
        };
        axis(low,0);
        if (high!==low) {axis(high,100);axis((low+high)/2,50);}
        if (line && points.length>1) {
            const svg=name=>document.createElementNS("http://www.w3.org/2000/svg",name);
            const graph=svg("svg"), shape=svg("polygon"), path=svg("polyline");
            graph.setAttribute("viewBox","0 0 1000 100");
            graph.setAttribute("preserveAspectRatio","none");
            graph.setAttribute("aria-hidden","true");
            const coords=points.map((p,i)=>[x(i)*10,y(p.amount)].join(",")).join(" ");
            path.setAttribute("points",coords);
            shape.setAttribute("points",x(0)*10+",100 "+coords+" "+x(points.length-1)*10+",100");
            graph.append(shape,path);
            chart.append(graph);
        }
        const buttons=points.map((entry,i)=>{
            const btn=create("button","",line?"cr-column cr-point":"cr-column");
            const mark=create("i");
            btn.style.left=x(i)+"%";
            btn.style.width=100/points.length+"%";
            mark.style.bottom=(line?height(entry.amount):Math.min(height(0),height(entry.amount)))+"%";
            if (!line) mark.style.height=Math.abs(100*entry.amount/span)+"%";
            btn.title=entry.text+" · "+fmt(entry.amount,active)+" "+labels[active];
            btn.setAttribute("aria-label",btn.title);
            btn.append(mark);
            btn.onclick=()=>{
                if (entry.row) {
                    selected=entry.row;
                    page=Math.floor(ranking(selection,active).indexOf(selected)/pageSize);
                    render();
                    get("clear").focus({preventScroll:true});
                } else show(i);
            };
            btn.onkeydown=e=>{
                if (!["ArrowRight","ArrowLeft"].includes(e.key)) return;
                e.preventDefault();
                show(i+(e.key==="ArrowRight"?1:-1));
                buttons[point].focus({preventScroll:true});
            };
            chart.append(btn);
            return btn;
        });
        function show(i) {
            point=Math.max(0,Math.min(points.length-1,i));
            buttons.forEach((btn,index)=>{
                btn.setAttribute("aria-pressed",String(point===index));
                btn.tabIndex=point===index?0:-1;
            });
            const current=points[point];
            get("reading").replaceChildren(create("b",fmt(current.amount,active)+" "+labels[active]),create("div",current.text));
            get("prev").disabled=!point;
            get("next").disabled=point===points.length-1;
        }
        const start=create("small",points[0].short,"cr-start");
        const end=create("small",points.at(-1).short,"cr-end");
        chart.append(start);
        if (points.length>1) chart.append(end);
        get("prev").onclick=()=>show(point-1);
        get("next").onclick=()=>show(point+1);
        show(points.length-1);
    }

    function renderRanking() {
        const ranked=ranking(selection,active);
        const target=get("rank");
        target.replaceChildren();
        get("rank-title").textContent=source.daily?"Top days":"Top videos";
        get("rank-by").textContent=labels[active];
        get("rank-note").textContent=ranked.length?"Select a bar to focus the charts. Select it again to clear.":"No values for this metric.";
        const maximum=Math.max(1,...ranked.map(r=>Math.abs(value(r,active))));
        const pages=Math.ceil(ranked.length/pageSize);
        page=Math.min(page,Math.max(0,pages-1));
        ranked.slice(page*pageSize,(page+1)*pageSize).forEach((row,i)=>{
            const btn=create("button","","cr-row");
            const count=value(row,active);
            btn.style.setProperty("--length",100*Math.abs(count)/maximum+"%");
            btn.title=description(row)+" · "+fmt(count,active);
            btn.append(create("span",String(page*pageSize+i+1)),create("span",description(row)),create("b",fmt(count,active,true)));
            btn.setAttribute("aria-pressed",String(selected===row));
            btn.onclick=()=>{
                selected=selected===row ? null : row;
                render();
                get("rank").children[i]?.focus({preventScroll:true});
                get("kpis").scrollIntoView({block:"nearest"});
            };
            target.append(btn);
        });
        get("pages").hidden=pages<=1;
        get("first").disabled=!page;
        get("last").disabled=page>=pages-1;
        get("page").textContent=(page+1)+" / "+pages;
    }

    function renderInsights() {
        const box=get("advice");
        box.replaceChildren();
        const item=(label,text)=>{
            const row=create("div");
            row.append(create("small",label),create("p",text));
            box.append(row);
        };
        if (source.publicChannel) {
            const current=visible[0];
            item(selected?"Selected video":"Latest matching upload",current.title);
            item("Published",date(current.date));
            const video=create("a","Watch on YouTube ↗");
            video.href=current.url;
            box.append(video);
            item("Explore","Select another bar to see its public counts. Open a Studio CSV to compare engagement across your own uploads.");
            return;
        }
        const viewed=ranking(visible,"views");
        const leader=viewed[0] || visible[0];
        const total=summary(viewed,"views").amount;
        if (viewed.length>1 && total>0) {
            const share=100*leader.views/total;
            item("Reach",clip(description(leader))+" accounted for "+share.toFixed(1)+"% of recorded views in this selection.");
        } else if (leader.history.length>=2) {
            const measured=leader.history.filter(s=>valid(s.views));
            if (measured.length>=2) {
                const first=measured[0],last=measured.at(-1);
                item("Recorded change",full.format(last.views-first.views)+" net views from "+stamp(first.time)+" to "+stamp(last.time)+".");
            }
        } else if (leader.reference?.views && valid(leader.views)) {
            const ref=leader.reference.views;
            item("Same collection",full.format(leader.views)+" views for this video. The median was "+full.format(ref.median)+
                " across "+ref.n+" videos on the same list. Upload ages may differ.");
        }
        const rated=ranking(visible,"rate").filter(r=>r.views>=100);
        const focus=selected || rated[0] || leader;
        const comparison=peers(selection,focus);
        if (comparison) {
            const direction=comparison.gap>0?"above":"below";
            const diff=Math.abs(comparison.gap);
            item("Similar reach",clip(description(focus))+" had a "+fmt(rate(focus),"rate")+" interaction rate, "+
                (diff<.005?"level with":diff.toFixed(2)+" percentage points "+direction)+" the median of "+comparison.count+
                " comparable "+units(comparison.count)+" ("+fmt(comparison.median,"rate")+").");
        } else if (rated.length>1) {
            item("Interaction leader",clip(description(rated[0]))+" led at "+fmt(rate(rated[0]),"rate")+" among "+rated.length+
                " "+units(rated.length)+" with 100+ views and complete counts.");
        }
        const signal=source.daily ? null : titleSignal(visible);
        if (signal) {
            item("Title pattern","The "+signal.count+" uploads mentioning “"+clip(signal.term,35)+"” averaged "+
                fmt(signal.avg,"rate")+" interactions per view versus "+fmt(signal.other,"rate")+
                " for the other "+signal.rest+". Test the theme again before drawing conclusions.");
        } else if (source.daily) {
            item("Next step","Check your publishing and promotion calendar against "+description(leader)+". Daily totals alone cannot attribute views to a specific upload.");
        } else if (visible.length>1 && rated.length>1 && rated[0]!==leader) {
            item("Try next","The most viewed upload and the interaction leader differ. Keep the topic fixed and test two opening hooks. Compare interactions per 100 views after equal time.");
        } else if (visible.length>1 && total>0) {
            item("Try next","Use the leading upload as a reference. Test one change to the title or thumbnail and compare click-through rates in Studio over the same time window.");
        } else if (selected && selection.length>1) {
            item("Next step","Compare this upload with another in the ranking. Similar view counts make interaction rates easier to interpret.");
        } else {
            item("More evidence needed","One upload or missing counts cannot establish a pattern. Try a longer date range or a Studio export with several videos.");
        }
        if (leader.url) {
            const link=create("a",selected?"Open video analytics ↗":"Inspect leading video ↗");
            link.href=leader.url;
            box.append(link);
        }
    }

    function render() {
        selection=selectRows(source.rows,filter.value,Number(period.value));
        if (!selection.includes(selected)) selected=null;
        visible=selected ? [selected] : selection;
        get("board").hidden=!visible.length;
        get("empty").hidden=!!visible.length;
        get("save").disabled=!visible.length;
        get("print").disabled=!visible.length;
        get("print-title").textContent=[source.name, selected ? description(selected) : "",
            filter.value ? "Title filter “"+clip(filter.value,60)+"”" : "",period.selectedOptions[0].text,
            "Chart metric · "+labels[active]].filter(Boolean).join(" / ");
        const dataset=source.demo ? "Demo · fictional data" : source.publicChannel ? "YouTube public uploads" : source===original ? "YouTube India sample" : "Private CSV";
        const dates=selection.map(r=>r.observed || r.date).filter(Boolean).sort();
        const last=dates.at(-1);
        const when=last ? (source===original?" · Last observed "+stamp(last):" · Through "+date(last)) : "";
        const warnings=[];
        if (source.skipped) warnings.push(source.skipped+" invalid rows skipped");
        if (source.totals) warnings.push("Summary rows excluded");
        const undated=source.rows.filter(r=>!r.date).length;
        if (undated) warnings.push(undated+" undated");
        get("caption").textContent=[dataset+" · "+visible.length+" of "+source.rows.length+" "+units(source.rows.length)+when,...warnings].join(" · ");
        window.TrendChat?.update({
            source, name:source.name, rows:visible, daily:source.daily, publicChannel:source.publicChannel,
            metric:active, focus:selected, dataset, filters:[filter.value,period.value],
            focusRow(row,key) {
                if (row && !selection.includes(row)) return;
                if (fields.includes(key)) active=key;
                selected=row;
                page=row?Math.floor(Math.max(0,ranking(selection,active).indexOf(row))/pageSize):0;
                render();
            }
        });
        if (!visible.length) {
            get("empty").textContent=source.rows.length?"No matching videos. Reset filters or try another title.":
                "This channel has no recorded videos here. Choose a channel or open a Studio CSV.";
            return;
        }
        renderCards();
        renderChart();
        renderRing();
        renderRanking();
        renderInsights();
    }

    function resetFilter() {
        selected=null;
        page=0;
        render();
    }
    get("reset").onclick=()=>{
        filter.value="";
        period.value="0";
        active="views";
        resetFilter();
    };
    get("clear").onclick=()=>{selected=null;render();};
    get("first").onclick=()=>{page--;renderRanking();};
    get("last").onclick=()=>{page++;renderRanking();};
    filter.oninput=period.onchange=resetFilter;
    const search=get("find");
    search.oninput=()=>{
        const q=search.value.toLowerCase().trim();
        let count=0;
        for (const a of get("options").children) {
            a.hidden=!a.firstElementChild.textContent.toLowerCase().includes(q);
            if (!a.hidden) count++;
        }
        get("none").hidden=count>0;
    };
    picker.ontoggle=()=>{if(picker.open){search.value="";search.oninput();search.focus();}};
    picker.onkeydown=event=>{
        if (event.key==="Escape"){picker.open=false;picker.querySelector("summary").focus();}
        if (event.target===search && event.key==="Enter") get("options").querySelector("a:not([hidden])")?.click();
    };
    document.addEventListener("click",event=>{if(!picker.contains(event.target)) picker.open=false;});
    get("file").onclick=()=>{
        get("upload-error").textContent="";
        modal.showModal();
    };
    const lookup=get("lookup");
    get("demo").onclick=async ()=>{
        const ticket=++lookupId;
        get("fetch").disabled=false;
        get("feedback").textContent="Opening the sample channel…";
        try {
            const response=await fetch(get("demo").dataset.file,{mode:"same-origin"});
            if (!response.ok) throw new Error();
            const demo=importCSV(await response.text());
            if (ticket!==lookupId) return;
            useSource({...demo,name:"Sample channel",demo:true});
            lookup.reset();
        } catch {
            if (ticket===lookupId) get("feedback").textContent="Could not load the sample. Try again or open your own CSV.";
        }
    };
    lookup.onsubmit=async event=>{
        event.preventDefault();
        const ticket=++lookupId;
        get("fetch").disabled=true;
        get("feedback").textContent="Loading public uploads from YouTube…";
        try {
            const response=await fetch(lookup.action,{method:"POST",body:new FormData(lookup),mode:"same-origin"});
            const data=await response.json();
            if (ticket!==lookupId) return;
            if (!response.ok) {
                get("feedback").textContent=data.error || "No data returned. Check the channel handle.";
                return;
            }
            useSource(data);
            lookup.reset();
        } catch {
            if (ticket===lookupId) get("feedback").textContent="Could not load this channel. Try again or choose a recorded channel.";
        } finally {
            if (ticket===lookupId) get("fetch").disabled=false;
        }
    };
    get("close").onclick=()=>modal.close();
    get("upload").onchange=async event=>{
        const file=event.target.files[0];
        if (!file) return;
        event.target.value="";
        try {
            if (file.size>8*1024*1024) throw new Error("Use a CSV up to 8 MB.");
            const data=importCSV(await file.text());
            if (!modal.open) return;
            useSource({...data,name:file.name});
            modal.close();
        } catch (error) {
            get("upload-error").textContent=error.message;
        }
    };
    get("back").onclick=()=>useSource(original);
    get("print").onclick=()=>window.print();
    get("save").onclick=()=>{
        const text=csv(visible,fields,source.daily);
        const a=create("a");
        a.href=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
        a.download="trendpulse-creator.csv";
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    useSource(original);
})();
