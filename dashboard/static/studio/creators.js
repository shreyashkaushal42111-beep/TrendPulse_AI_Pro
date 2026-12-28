"use strict";
(() => {
    const {labels, value, summary, ranking, rate, peers, titleSignal, importCSV, csv} = CreatorData;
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
    const model=CreatorSelection;
    let s=model.empty(), view, ranges=[], printing=false;
    const undo=[];
    let lookupId=0, groupId=0;
    const pageSize=5;
    const units = count => source.daily ? (count===1?"day":"days") : (count===1?"video":"videos");
    const description = r => source.daily ? date(r.date) : r.title;
    const filter=get("filter"), period=get("period"), picker=get("picker");

    function useSource(next) {
        lookupId++;
        get("fetch").disabled=false;
        get("feedback").textContent="";
        source=next;
        get("shorts-note").hidden=true;
        const archive = source===original;
        const jump=get("compare");
        if (jump) {
            const compare=new URL(jump.href);
            compare.search="";
            if (source.publicChannel) compare.searchParams.set("handle",source.publicChannel.handle || source.publicChannel.url);
            else if (archive && source.name) compare.searchParams.set("archive",source.name);
            jump.href=compare.href;
        }
        const ready=source.rows.length>0;
        get("name").textContent=ready?source.name:"Channel analytics";
        document.title=(ready && (archive || source.publicChannel) ? source.name : "Channel analytics")+" · TrendPulse AI Pro";
        get("eyebrow").textContent=ready?"Channel analytics":"YouTube analytics";
        get("actions").hidden=get("report").hidden=!ready;
        get("start").hidden=ready;
        get("back").setAttribute("aria-expanded","false");
        get("back").textContent="Change channel";
        get("compare").hidden=!archive && !source.publicChannel;
        get("upload-error").textContent="";
        showSource("public");
        if (!ready) {
            if (source.name) get("feedback").textContent="This channel is no longer in the archive. Look it up on YouTube.";
            return;
        }
        filter.hidden=source.daily;
        const local=!!(source.studio || source.manual);
        const fillFormats=()=>{
            get("format").replaceChildren(...CreatorData.formatOptions(source.rows,local));
            get("format").hidden=get("format").options.length<2;
        };
        fillFormats();
        get("earn-links").hidden=local;
        const planner=new URL(get("plan-shorts").href);
        planner.search=local?"":new URLSearchParams({channel:source.publicChannel?.handle||source.name});
        get("plan-shorts").href=planner.href;
        get("shorts-link").hidden=!source.publicChannel;
        if (source.publicChannel) get("shorts-link").href=source.publicChannel.url+"/shorts";
        EarningsUI.start(source,render,()=>{
            fillFormats();
            undo.length=0;
            change({format:"",focus:null},false);
        },row=>focus(s.focus===row?null:row));
        get("save").hidden=!!source.publicChannel;
        fields=Object.keys(labels).filter(k=>source.rows.some(r=>valid(value(r,k))));
        for (const k of ["views","likes","comments"]) {
            if (source.publicChannel && !fields.includes(k)) fields.push(k);
        }
        period.disabled=!source.rows.some(r=>r.date);
        get("period").setAttribute("aria-label",source.daily?"Reporting dates":"Publish dates");
        s=model.empty();
        ranges=model.viewRanges(source.rows);
        undo.length=0;
        page=0;
        active="views";
        showProfile();
        render();
    }

    function showProfile() {
        const box=get("profile"), info=source.publicChannel;
        box.replaceChildren();
        box.hidden=!info;
        if (!info) return;
        if (info.thumbnail) {
            const img=create("img");
            img.alt="";
            img.className="cp-profile";
            img.referrerPolicy="no-referrer";
            img.onerror=()=>img.remove();
            img.src=info.thumbnail;
            box.append(img);
        }
        const link=create("a",(info.handle||"YouTube")+" ↗");
        link.href=info.url;
        box.append(link);
        if (info.country) box.append(create("span","Country · "+info.country));
        box.append(create("strong","Channel totals"));
        for(const [k,n] of [["subscribers",info.subscribers],["views",info.views],["public videos",info.videos]]) {
            const span=create("span",fmt(n,k,true)+" "+k);
            span.title=fmt(n,k)+" "+k;
            box.append(span);
        }
        if (info.created) box.append(create("span","Joined "+date(info.created)));
        box.append(create("small","Lifetime figures stay fixed"));
    }

    function change(part,remember=true) {
        if (remember) {
            undo.push({s,page,active});
            if (undo.length>20) undo.shift();
        }
        s={...s,capture:null,...part};
        if (!Object.hasOwn(part,"focus")) page=0;
        render();
    }
    function selectGroup(items,label,chart) {
        change({group:{members:new Set(items),label,chart,id:++groupId},focus:null});
    }
    function focus(row) {
        page=row?Math.floor(Math.max(0,ranking(view.ranked,active).indexOf(row))/pageSize):0;
        change({focus:row});
    }
    function tags() {
        const list=[];
        if (s.query) list.push(["Title · "+s.query,{query:""}]);
        if (s.format) list.push([s.format==="tag"?"#Shorts in title":s.format,{format:""}]);
        if (s.period!=="0") list.push([s.period==="custom"?
            (s.from||"Start")+" – "+(s.to||"Latest"):period.selectedOptions[0].text,{period:"0",from:"",to:""}]);
        if (s.day!=null) list.push([model.days[s.day],{day:null}]);
        if (s.band) list.push([s.band.name+" views",{band:null}]);
        if (s.group) list.push([s.group.label,{group:null}]);
        if (s.focus) list.push([description(s.focus),{focus:null}]);
        if (s.capture) list.push([stamp(s.capture.time),{capture:null}]);
        return list;
    }
    function renderFilters() {
        filter.value=s.query;
        get("format").value=s.format;
        period.value=s.period;
        get("dates").hidden=s.period!=="custom";
        get("from").value=s.from;
        get("to").value=s.to;
        get("date-error").textContent="";
        get("undo").hidden=!undo.length;
        get("tags").replaceChildren(...tags().map(([text,remove])=>{
            const b=create("button",text+"  ×");
            b.type="button";
            b.title="Remove "+text;
            b.setAttribute("aria-label",b.title);
            b.onclick=()=>change(remove);
            return b;
        }));
        get("filters").hidden=!undo.length && !get("tags").children.length;
    }
    function renderCards() {
        const cards=get("kpis");
        cards.replaceChildren();
        const colors=["#b69aff","#67ddc3","#84b1ff","#f5bc7f","#de97e3","#78d6eb","#f6a29b","#54c4fb"];
        fields.forEach((k,i)=>{
            const stat=summary(visible,k);
            const b=create("button","","cr-stat");
            b.type="button";
            b.dataset.metric=k;
            b.style.setProperty("--tone",colors[i]);
            b.setAttribute("aria-pressed",String(active===k));
            b.title=labels[k]+" · "+fmt(stat.amount,k)+" · "+stat.count+" of "+visible.length+" measured";
            b.setAttribute("aria-label",b.title);
            const caption=stat.count<visible.length?stat.count+" of "+visible.length+" measured":
                k==="rate"?"Per 100 views":visible.length===1?(s.capture?"At capture":source.daily?"Selected day":"Selected video"):
                fmt(stat.amount/stat.count,k,true)+" per "+units(1);
            b.append(create("span",labels[k]),create("strong",fmt(stat.amount,k,true)),create("small",caption));
            b.onclick=()=>{
                active=k;page=0;render();
                cards.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
            };
            cards.append(b);
        });
    }

    function renderRing() {
        const target=get("ring");
        const list=printing?visible:view.byBand;
        get("ring-title").textContent=source.daily?"Views per day":"Views per video";
        get("band-note").textContent=s.capture?"Select the slice to return to latest counts":"Select a view range to filter the report";
        const circle=create("div","","cr-donut");
        const graph=document.createElementNS("http://www.w3.org/2000/svg","svg");
        graph.setAttribute("viewBox","0 0 120 120");
        graph.setAttribute("aria-hidden","true");
        const center=create("div");
        center.append(create("strong",full.format(visible.length)),create("small",units(visible.length)));
        circle.append(graph,center);
        const legend=create("div","","cr-key");
        const colors=["#88aeff","#b299ff","#67dfc7","#f3ba71"];
        let offset=0;
        (s.capture?model.viewRanges(visible):ranges).forEach((band,i)=>{
            const count=list.filter(r=>band.includes(r.views)).length;
            const percent=100*count/list.length;
            const apply=()=>s.capture?change({capture:null}):change({band:s.band===band?null:band});
            const btn=create("button","","cr-legend");
            btn.type="button";
            btn.style.setProperty("--tone",colors[i]);
            btn.append(create("i"),create("span",band.name),create("b",full.format(count)));
            btn.disabled=!count;
            btn.title=band.name+" views · "+count+" "+units(count)+" · "+percent.toFixed(1)+"%";
            btn.setAttribute("aria-label",btn.title);
            btn.setAttribute("aria-pressed",String(!!s.capture || s.band===band));
            btn.onclick=apply;
            legend.append(btn);
            if (!count) return;
            const arc=document.createElementNS(graph.namespaceURI,"circle");
            const length=percent===100?100:Math.max(percent*.8,percent-.8);
            const attrs={cx:60,cy:60,r:47,pathLength:100,fill:"none",stroke:colors[i],
                "stroke-width":s.band===band?21:17,"stroke-dasharray":length+" "+(100-length),
                "stroke-dashoffset":-offset,opacity:s.capture||!s.band||s.band===band?1:.28,transform:"rotate(-90 60 60)"};
            for (const [key,v] of Object.entries(attrs)) arc.setAttribute(key,v);
            const title=document.createElementNS(graph.namespaceURI,"title");
            title.textContent=btn.title;arc.append(title);
            arc.onclick=apply;
            graph.append(arc);
            offset+=percent;
        });
        target.replaceChildren(circle,legend);
    }

    function renderWeek() {
        const groups=model.week(printing?visible:view.byDay,active);
        const max=Math.max(1,...groups.map(g=>Math.abs(g.amount||0)));
        get("week-title").textContent=source.daily?"Day of week":"Publish weekday";
        get("week-by").textContent=labels[active];
        get("week-note").textContent=s.capture?"Select the day to return to latest counts":source.daily?"Grouped by reporting date":"Grouped by upload date";
        get("week").replaceChildren(...groups.map(g=>{
            const btn=create("button","","cr-day");
            btn.type="button";
            btn.dataset.day=g.id;
            btn.title=g.name+" · "+g.items.length+" "+units(g.items.length)+" · "+fmt(g.amount,active)+" "+labels[active].toLowerCase();
            btn.setAttribute("aria-label",btn.title);
            btn.disabled=!g.items.length;
            btn.setAttribute("aria-pressed",String(s.day===g.id));
            btn.style.setProperty("--length",100*Math.abs(g.amount||0)/max+"%");
            if(g.amount<0) btn.classList.add("negative");
            btn.append(create("span",g.id===7?g.name:g.name.slice(0,3)),create("i"),create("b",fmt(g.amount,active,true)));
            btn.onclick=()=>s.capture?change({capture:null}):change({day:s.day===g.id?null:g.id});
            return btn;
        }));
    }

    function chartData() {
        const single=view.single;
        if (single?.history?.length>1 && !(printing && s.capture)) {
            const captures=single.history.filter(sample=>valid(value(sample,active)));
            if (captures.length) return {
                title:labels[active]+" by capture", line:true,
                note:"Select a point to see recorded counts · "+clip(single.title,52),
                points:captures.map(sample=>({text:stamp(sample.time),short:stamp(sample.time).replace(/ \d{4}| IST/g,""),
                    amount:value(sample,active),chosen:sample===s.capture,
                    pick:()=>change({capture:s.capture===sample?null:sample})}))
            };
        }
        const {points,dated,step}=model.batches(printing?visible:view.byDate,active);
        for (const entry of points) {
            const {items,start}=entry, first=items[0], last=items.at(-1);
            const range=dated ? date(first.date)+(last.date!==first.date?" – "+date(last.date):"")
                : "Rows "+start+"–"+(start+items.length-1);
            entry.text=items.length>1 ? range+" · "+items.length+" "+units(items.length)
                : (dated && !source.daily ? date(first.date)+" · " : "")+description(first);
            entry.short=dated?date(first.date).split(" ").slice(0,2).join(" "):"#"+start;
            entry.chosen=s.group?.chart==="timeline" && items.every(r=>s.group.members.has(r));
            entry.pick=()=>entry.chosen?change({group:null}):selectGroup(items,entry.text,"timeline");
        }
        const title=labels[active]+(source.daily ? " by date" : " by video");
        const note=dated ? source.daily ? "Daily totals in date order" : "Recorded totals in publication order" : "Recorded totals in file order";
        return {title,line:false,points,note:note+(step>1?" · Up to "+step+" "+units(step)+" per bar":"")};
    }

    function renderChart() {
        const {points,title,line,note}=chartData(), chart=get("plot");
        get("chart-title").textContent=title;
        get("chart-note").textContent=points.length ? note : "No recorded values for this metric.";
        get("clear").hidden=!(s.capture || s.focus || s.group);
        get("clear").textContent=s.capture?"Latest counts ×":"Clear selection ×";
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
            btn.setAttribute("aria-pressed",String(!!entry.chosen));
            btn.onclick=entry.pick;
            btn.onfocus=btn.onmouseenter=()=>show(i);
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
                btn.classList.toggle("reading",point===index);
                btn.tabIndex=point===index?0:-1;
            });
            const current=points[point];
            get("reading").replaceChildren(create("b",fmt(current.amount,active)+" "+labels[active]),create("div",current.text));
            VideoLinks.append(get("reading"),line?view.single:current.items.length===1?current.items[0]:null);
            get("prev").disabled=!point;
            get("next").disabled=point===points.length-1;
        }
        const start=create("small",points[0].short,"cr-start");
        const end=create("small",points.at(-1).short,"cr-end");
        chart.append(start);
        if (points.length>1) chart.append(end);
        if (!line && points.length>=6) {
            const step=Math.ceil(points.length/4);
            for(let i=step;i<points.length-1;i+=step) {
                const tick=create("small",points[i].short,"cr-mid");
                tick.style.left=x(i)+"%";
                chart.append(tick);
            }
        }
        get("prev").onclick=()=>show(point-1);
        get("next").onclick=()=>show(point+1);
        const index=points.findIndex(p=>p.chosen);
        show(index<0?points.length-1:index);
    }

    function renderRanking() {
        const ranked=ranking(printing?visible:view.ranked,active);
        const target=get("rank");
        target.replaceChildren();
        get("rank-title").textContent=source.daily?"Top days":"Top videos";
        get("rank-by").textContent=labels[active];
        get("rank-note").textContent=s.capture?"Select the video to return to latest counts.":ranked.length?"Select a bar to focus the charts. Select it again to clear.":"No values for this metric.";
        const maximum=Math.max(1,...ranked.map(r=>Math.abs(value(r,active))));
        const pages=Math.ceil(ranked.length/pageSize);
        if (printing) page=0;
        page=Math.min(page,Math.max(0,pages-1));
        ranked.slice(page*pageSize,(page+1)*pageSize).forEach((row,i)=>{
            const btn=create("button","","cr-row");
            const count=value(row,active);
            btn.style.setProperty("--length",100*Math.abs(count)/maximum+"%");
            if(count<0) btn.classList.add("negative");
            btn.title=description(row)+" · "+fmt(count,active);
            btn.append(create("span",String(page*pageSize+i+1)),create("span",description(row)),create("b",fmt(count,active,true)));
            btn.setAttribute("aria-pressed",String(s.focus===row || !!s.capture));
            btn.onclick=()=>{
                if (s.capture) change({capture:null});
                else focus(s.focus===row?null:row);
                get("rank").querySelectorAll(".cr-row")[i]?.focus({preventScroll:true});
            };
            target.append(VideoLinks.beside(btn,row));
        });
        get("pages").hidden=pages<=1;
        get("first").disabled=!page;
        get("last").disabled=page>=pages-1;
        get("page").textContent=(page+1)+" / "+pages;
    }
    function renderInsights() {
        const box=get("advice");
        box.replaceChildren();
        const item=(label,text,video)=>{
            const row=create("div");
            row.append(create("small",label),create("p",text));
            VideoLinks.append(row.lastChild,video,true);
            box.append(row);
        };
        const order=ranking(visible,active);
        const metric=labels[active].toLowerCase();
        const totals=summary(visible,active);
        if (!order.length) {
            item("Missing counts","No "+metric+" were reported for this selection. Pick a different metric.");
        } else if (visible.length===1) {
            const r=visible[0];
            const text=source.daily?date(r.date):clip(r.title,85)+(r.date?" · "+date(r.date):"");
            item(s.capture?"As of "+stamp(s.capture.time):source.daily?"Selected day":"Selected upload",text);
            const score=rate(r);
            if (score!==null) item("Interaction rate",fmt(score,"rate")+" · "+fmt(r.likes,"likes")+" likes and "+fmt(r.comments,"comments")+" comments on "+fmt(r.views,"views")+" views.");
        } else {
            const first=order[0], n=value(first,active);
            const share=totals.amount>0 && active!=="rate" && active!=="subscribers"?
                " ("+(100*n/totals.amount).toFixed(1)+"% of measured "+metric+")":"";
            item("Highest "+metric,clip(description(first))+" · "+fmt(n,active)+share+".");
            if (order.length<visible.length) item("Coverage",totals.count+" of "+visible.length+" "+units(visible.length)+" reported "+metric+".");
        }
        const viewed=ranking(visible,"views");
        const leader=viewed[0] || visible[0];
        const total=summary(viewed,"views").amount;
        if (active!=="views" && viewed.length>1 && total>0) {
            const share=100*leader.views/total;
            item("Reach",clip(description(leader))+" accounted for "+share.toFixed(1)+"% of recorded views in this selection.",leader);
        } else if (visible.length===1 && leader.history?.length>=2) {
            const measured=leader.history.filter(s=>valid(s.views));
            if (measured.length>=2) {
                const first=measured[0],last=measured.at(-1);
                item("Recorded change",full.format(last.views-first.views)+" net views from "+stamp(first.time)+" to "+stamp(last.time)+".");
            }
        } else if (visible.length===1 && leader.reference?.views && valid(leader.views)) {
            const ref=leader.reference.views;
            item("Same collection",full.format(leader.views)+" views for this video. The median was "+full.format(ref.median)+
                " across "+ref.n+" videos on the same list. Upload ages may differ.");
        }
        const rated=ranking(visible,"rate").filter(r=>r.views>=100);
        const focus=selected || rated[0] || leader;
        const comparison=s.capture?null:peers(selection,focus);
        if (comparison) {
            const direction=comparison.gap>0?"above":"below";
            const diff=Math.abs(comparison.gap);
            item("Similar reach",clip(description(focus))+" had a "+fmt(rate(focus),"rate")+" interaction rate, "+
                (diff<.005?"level with":diff.toFixed(2)+" percentage points "+direction)+" the median of "+comparison.count+
                " comparable "+units(comparison.count)+" ("+fmt(comparison.median,"rate")+").",focus);
        } else if (rated.length>1) {
            item("Interaction leader",clip(description(rated[0]))+" led at "+fmt(rate(rated[0]),"rate")+" among "+rated.length+
                " "+units(rated.length)+" with 100+ views and complete counts.",rated[0]);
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
        } else if (s.capture) {
            item("Snapshot","These are recorded counts at the selected time. Choose a different point to compare observations.");
        } else if (selected && selection.length>1) {
            item("Next step","Compare this upload with another in the ranking. Similar view counts make interaction rates easier to interpret.");
        } else {
            item("More evidence needed","One upload or missing counts cannot establish a pattern. Try a longer date range or a Studio export with several videos.");
        }
        const featured=order[0]||leader;
        if (featured.url && !VideoLinks.videoId(featured.url)) {
            const link=create("a",selected?"Open video analytics ↗":"Inspect leading video ↗");
            link.href=featured.url;
            box.append(link);
        }
        VideoLinks.append(box,featured);
    }


    function filterPoint(p,key) {
        if (fields.includes(key)) active=key;
        if (p.capture && view.single?.history.includes(p.capture)) {
            change({capture:p.capture});
        } else if (s.capture) {
            // Chat only has one historical row in this mode.
            render();
        } else if (p.row && visible.includes(p.row)) focus(p.row);
        else if (p.rows?.length) {
            const picked=new Set(p.rows);
            const items=visible.filter(row=>picked.has(row));
            if (items.length) selectGroup(items,p.label,"chat");
        }
        get("kpis").scrollIntoView({block:"nearest"});
    }
    function render() {
        view=model.select(source.rows,s);
        selection=view.ranked;
        visible=view.visible;
        selected=s.focus || s.capture ? visible[0] : null;
        renderFilters();
        get("board").hidden=get("kpis").hidden=!visible.length;
        get("empty").hidden=!!visible.length;
        get("save").disabled=!visible.length;
        get("print").disabled=!visible.length;
        get("print-title").textContent=[source.name,...tags().map(t=>t[0]),"Chart metric · "+labels[active]].filter(Boolean).join(" / ");
        const dataset=source.publicChannel ? "YouTube public uploads" : source===original ? "India archive" : source.manual?"Your entries":"Private CSV";
        const earnings=EarningsUI.render(visible);
        const dates=visible.map(r=>r.observed || r.date).filter(Boolean).sort();
        const last=dates.at(-1);
        const when=last ? (source===original?" · Last observed "+stamp(last):" · Through "+date(last)) : "";
        const warnings=[];
        if (source.skipped) warnings.push(source.skipped+" invalid rows skipped");
        if (source.totals) warnings.push("Summary rows excluded");
        const undated=source.rows.filter(r=>!r.date).length;
        if (undated) warnings.push(undated+" undated");
        if (s.format==="tag") warnings.push("Title tag only · format unverified");
        get("caption").textContent=[dataset+" · "+visible.length+" of "+source.rows.length+" "+units(source.rows.length)+when,...warnings].join(" · ");
        if (!printing) window.TrendChat?.update({
            source, name:source.name, rows:visible, daily:source.daily, publicChannel:source.publicChannel,
            metric:active, focus:selected, dataset, earnings, currency:EarningsUI.currency(),
            filters:[active,s.query,s.format,s.period,s.from,s.to,s.day,s.band?.name,s.group?.id,s.capture?.time,
                earnings?.amount,earnings?.count,EarningsUI.currency(),...Object.values(EarningsUI.rates())],
            filterPoint, focusRow(row) {
                if (!row && s.capture) change({capture:null});
                else if (!row || selection.includes(row)) focus(row);
            }
        });
        if (!visible.length) {
            get("empty").textContent=source.rows.length?"No matching "+units(2)+". Remove a filter or choose Reset.":
                "This channel has no recorded videos here. Choose a channel or open a Studio CSV.";
            return;
        }
        renderCards();
        renderChart();
        renderRing();
        renderWeek();
        renderRanking();
        renderInsights();
    }

    get("reset").onclick=()=>{
        if (tags().length || active!=="views") undo.push({s,page,active});
        s=model.empty();active="views";page=0;
        render();
    };
    get("undo").onclick=()=>{
        if (!undo.length) return;
        ({s,page,active}=undo.pop());
        render();
    };
    get("clear").onclick=()=>change(s.capture?{capture:null}:s.focus?{focus:null}:{group:null});
    get("first").onclick=()=>{page--;renderRanking();};
    get("last").onclick=()=>{page++;renderRanking();};
    filter.oninput=()=>change({query:filter.value,focus:null},!s.query || !filter.value || !!s.focus);
    get("format").onchange=()=>change({format:get("format").value,focus:null});
    period.onchange=()=>{
        const dates=source.rows.map(r=>r.date).filter(Boolean).sort();
        const custom=period.value==="custom";
        change({period:period.value,from:custom?dates[0]:"",to:custom?dates.at(-1):"",focus:null});
    };
    for (const id of ["from","to"]) get(id).onchange=()=>{
        const from=get("from").value,to=get("to").value;
        if (from && to && from>to) {
            get("date-error").textContent="The end date must be on or after the start date.";
            get(id).value=s[id];
        } else change({from,to,focus:null});
    };
    let savedPage=0;
    window.addEventListener("beforeprint",()=>{
        if (printing) return;
        savedPage=page;printing=true;render();
    });
    window.addEventListener("afterprint",()=>{printing=false;page=savedPage;render();});
    const search=get("find");
    search.oninput=()=>{
        const q=search.value.toLowerCase().trim();
        let count=0;
        for (const a of get("options").children) {
            a.hidden=!!q && !ChannelPicker.match(a.firstElementChild.textContent,q);
            if (!a.hidden) count++;
        }
        get("none").hidden=count>0;
    };
    const lookup=get("lookup");
    const handle=get("handle");
    const archiveMatches=Array.from(get("options").children,a=>({
        name:a.firstElementChild.textContent,count:a.lastElementChild.textContent.split(" ")[0],
        open:()=>a.click()
    }));
    const channelPicker=ChannelPicker.mount(lookup,[handle],{
        recorded:()=>archiveMatches,
        onPick:()=>{FieldErrors.set(handle);lookup.requestSubmit();},
        onEdit:()=>{
            lookupId++;
            get("fetch").disabled=false;
            get("feedback").textContent="";
            get("fetch").textContent=ChannelPicker.directList(handle.value)?.length?"Analyze channel →":"Search →";
        }
    });
    const saved=SavedChannels.mount(get("start"),item=>{
        if (item.mode==="public") channelPicker.useSaved(handle,item);
        else {
            const record=archiveMatches.find(channel=>channel.name===item.ref);
            if (record) record.open();
            else get("feedback").textContent="This channel has left the archive. Try searching YouTube.";
        }
    },get("pin"),get("pin-note"));
    function showSource(mode) {
        FieldErrors.set(handle);
        channelPicker.close();
        for(const key of ["public","archive","csv","manual"]) get(key).setAttribute("aria-pressed",String(key===mode));
        lookup.hidden=mode!=="public";
        picker.hidden=mode!=="archive";
        get("import").hidden=mode!=="csv";
        get("calc").hidden=mode!=="manual";
        const channel=source.rows.length ? SavedChannels.entry(source===original?"archive":"public",source) : null;
        saved(mode,channel);
        get("feedback").textContent="";
        if (mode==="archive") {search.value="";search.oninput();search.focus();}
    }
    for(const key of ["public","archive","csv","manual"]) get(key).onclick=()=>{
        lookupId++;
        get("fetch").disabled=false;
        showSource(key);
    };
    EarningsUI.setup(useSource);
    for (const [id,key] of [["open-calc","manual"],["open-studio","csv"]]) get(id).onclick=()=>{
        if (get("start").hidden) get("back").click();
        get(key).click();
        get(key).focus();
        get("start").scrollIntoView({block:"start"});
    };
    get("file").onclick=()=>get("upload").click();
    lookup.onsubmit=async event=>{
        event.preventDefault();
        const choice=channelPicker.values(handle);
        if (!choice?.length) {
            channelPicker.find(handle);
            return;
        }
        channelPicker.close();
        const previousSearch=channelPicker.query(handle);
        const ticket=++lookupId;
        const controller=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),30000);
        get("fetch").disabled=true;
        get("feedback").textContent="Loading public uploads from YouTube…";
        try {
            const body=new FormData(lookup);
            body.set("creator",choice[0]);
            const response=await fetch(lookup.action,{method:"POST",body,mode:"same-origin",signal:controller.signal});
            const data=await response.json();
            if (ticket!==lookupId) return;
            if (!response.ok) {
                get("feedback").textContent=data.error || "No data returned. Check the channel.";
                if (previousSearch) {
                    channelPicker.clear();
                    handle.value=previousSearch;
                    channelPicker.find(handle);
                } else if (response.status===404 && choice[0].startsWith("@")) channelPicker.find(handle);
                return;
            }
            useSource(data);
            channelPicker.clear();
            get("fetch").textContent="Search →";
            lookup.reset();
            handle.value=previousSearch;
        } catch {
            if (ticket===lookupId) get("feedback").textContent=controller.signal.aborted ?
                "YouTube took too long. Try again or choose a recorded channel." :
                "Could not load this channel. Try again or choose a recorded channel.";
        } finally {
            clearTimeout(timeout);
            if (ticket===lookupId) get("fetch").disabled=false;
        }
    };
    get("upload").onchange=async event=>{
        const file=event.target.files[0];
        if (!file) return;
        event.target.value="";
        const ticket=++lookupId;
        try {
            if (file.size>8*1024*1024) throw new Error("Use a CSV up to 8 MB.");
            const data=importCSV(await file.text());
            if (ticket!==lookupId) return;
            useSource({...data,name:file.name});
            if (location.hash==="#shorts") {
                if (data.rows.some(row=>row.format==="Shorts")) {
                    get("format").value="Shorts";
                    get("format").onchange();
                } else {
                    get("shorts-note").hidden=false;
                }
            }
        } catch (error) {
            get("upload-error").textContent=error.message;
        }
    };
    get("back").onclick=()=>{
        lookupId++;
        get("fetch").disabled=false;
        const opening=get("start").hidden;
        get("start").hidden=!opening;
        get("back").setAttribute("aria-expanded",String(opening));
        get("back").textContent=opening?"Close":"Change channel";
        if (opening) {showSource("public");get("handle").focus();}
        else channelPicker.close();
    };
    get("print").onclick=()=>window.print();
    get("save").onclick=()=>{
        const text=csv(visible,fields,source.daily,Earnings.columns(source,EarningsUI.currency(),EarningsUI.rates()));
        const a=create("a");
        a.href=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
        a.download="trendpulse-creator.csv";
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    useSource(original);
    function openTool() {
        const hash=location.hash;
        if (hash.startsWith("#lookup=")) {
            const id=new URLSearchParams(hash.slice(1)).get("lookup");
            if (!id || id.length>300 || ChannelPicker.directList(id)?.length!==1) return;
            if (get("start").hidden) get("back").click();
            get("public").click();
            channelPicker.clear();
            handle.value=id;
            get("fetch").textContent="Analyze channel →";
            // Only follow on-site dashboard selections automatically.
            if (document.referrer && new URL(document.referrer).origin===location.origin) lookup.requestSubmit();
            return;
        }
        const market=new URLSearchParams(hash.slice(1)).get("countries");
        const mode=market!==null?"public":{"#earnings":"manual","#csv":"csv","#shorts":"csv"}[hash];
        if (!mode) return;
        if (get("start").hidden) get("back").click();
        get(mode).click();
        get(mode).focus();
        if (market!==null) {
            const browser=document.querySelector(".country-browser"),select=browser.querySelector("select");
            if (market && Array.from(select.options).some(o=>o.value===market)) {
                select.value=market;
                select.dispatchEvent(new Event("country-sync"));
                if (browser.open) select.onchange();
            }
            browser.open=true;
        }
    }
    window.addEventListener("hashchange",openTool);
    openTool();
})();
