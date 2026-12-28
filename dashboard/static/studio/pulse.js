"use strict";

function frequencies(rows) {
    const counts = new Map();
    for (const row of rows) for (const word of row.words)
        counts.set(word, (counts.get(word) || 0) + 1);
    return counts;
}

function topicSeries(history, word) {
    return history.map(sample => {
        const count = Object.hasOwn(sample.counts,word) ? sample.counts[word] : 0;
        return {...sample, count, share: 100*count/sample.size};
    });
}

// Compare shares, since two India lists can contain different numbers of videos.
function risingTopics(history, counts) {
    const [before,now] = history.slice(-2);
    if (!(before?.size > 0 && now?.size > 0)) return [];
    return Object.keys(now.counts).filter(key=>counts.has(key) && now.counts[key]>=2).map(key=>{
        const [start,end] = topicSeries([before,now],key).map(r=>r.share);
        return {key,start,end,gain:end-start};
    }).filter(t=>t.gain>=0.1).sort((a,b)=>b.gain-a.gain || b.end-a.end).slice(0,3);
}

// Fit the next share on the prior share in percentage points, with an
// unpenalized intercept. Hold back the final three targets for rolling checks.
function estimate(shares) {
    if (shares.length < 8 || shares.filter(x => x > 0).length < 3) return null;
    const mean = xs => xs.reduce((s,n) => s+n,0)/xs.length;
    function ridge(past) {
        const x = past.slice(0,-1);
        const mx = mean(x), my = mean(past.slice(1));
        const cov = x.reduce((s,v,i) => s+(v-mx)*(past[i+1]-my),0);
        const slope = cov / (1 + x.reduce((s,v) => s+(v-mx)**2,0));
        return Math.max(0, Math.min(100,my+slope*(past.at(-1)-mx)));
    }
    const errors = [], baseline = [];
    for (let i=shares.length-3; i<shares.length; i++) {
        errors.push(Math.abs(ridge(shares.slice(0,i))-shares[i]));
        baseline.push(Math.abs(shares[i-1]-shares[i]));
    }
    const regression = mean(errors) < mean(baseline);
    return {
        predicted: regression ? ridge(shares) : shares.at(-1),
        model: regression ? "Ridge regression" : "Last observed share",
        error: mean(regression ? errors : baseline)
    };
}

// Binary term frequency prevents repeated title tags from inflating similarity.
function related(rows, seed, counts) {
    const weight = w => (1 + Math.log((rows.length + 1) / (1 + counts.get(w)))) ** 2;
    const norm = row => Math.sqrt(row.words.reduce((s,w) => s + weight(w), 0));
    const keys = new Set(seed.words);
    const length = norm(seed);
    return rows.filter(r => r !== seed).map(row => {
        const common = row.words.filter(w => keys.has(w));
        const dot = common.reduce((s,w) => s + weight(w), 0);
        return {row, common, score: dot ? dot / (length * norm(row)) : 0};
    }).filter(m => m.score > 0).sort((a,b) => b.score - a.score).slice(0,3);
}

function anomaly(rows) {
    if (rows.length < 10) return null;
    const mean = a => a.reduce((s,x) => s+x,0) / a.length;
    const axes = ["views","likes","comments_count"].map(k => {
        const values = rows.map(r => Math.log1p(Math.max(0,r[k])));
        const center = mean(values);
        const scale = Math.sqrt(mean(values.map(x => (x-center)**2))) || 1;
        return values.map(x => (x-center)/scale);
    });
    const distances = rows.map((_,i) => {
        const d = rows.map((_,j) => Math.hypot(...axes.map(a => a[i]-a[j])));
        return mean(d.sort((a,b) => a-b).slice(1,6));
    });
    const high = Math.max(...distances);
    if (high <= Math.min(...distances) + 1e-8) return null;
    const idx = distances.indexOf(high);
    const magnitude = axes.map(a => Math.abs(a[idx]));
    const axis = magnitude.indexOf(Math.max(...magnitude));
    return {row:rows[idx], feature:["views","likes","comments"][axis],
            direction:axes[axis][idx] >= 0 ? "above" : "below"};
}

function csvCell(value) {
    const s = String(value);
    return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : "") + s.replaceAll('"','""') + '"';
}

// Shared selection model for the visuals, chat and downloads. Each chart may
// omit its own dimension so another choice remains accessible after filtering.
const measures = {views:"Views",likes:"Likes",comments_count:"Comments",rate:"Interaction rate",videos:"Videos"};
const ranges = [
    {name:"Under 10K",min:0,color:"#82aaff"},
    {name:"10K to <100K",min:10000,color:"#56d9bf"},
    {name:"100K to <1M",min:100000,color:"#af95ff"},
    {name:"1M or more",min:1000000,color:"#f8b270"}
];
const shortNum = new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});
const day = 86400000;
const dateOf = r => r.upload_date?.slice(0,10)||"";
const dayText = d => d ? new Date(d+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}) : "Undated";
const offsetDate = (d,n) => new Date(Date.parse(d)+n*day).toISOString().slice(0,10);
const rangeOf = r => ranges.findLastIndex(b=>Number.isFinite(r.views) && r.views>=b.min);
const show = (n,key,compact=false) => n==null?"—":key==="rate"?n.toFixed(2)+"%":compact?shortNum.format(n):n.toLocaleString("en-US");
function measure(rows,key) {
    if (key==="videos") return rows.length;
    if (key==="rate") {
        const valid=rows.filter(r=>r.views>0 && Number.isFinite(r.likes) && Number.isFinite(r.comments_count));
        const views=measure(valid,"views");
        return views?100*(measure(valid,"likes")+measure(valid,"comments_count"))/views:null;
    }
    if (rows.length && !rows.some(r=>Number.isFinite(r[key]))) return null;
    return rows.reduce((sum,r)=>sum+(Number.isFinite(r[key])?r[key]:0),0);
}
function selectRows(all,s,skip="") {
    const q=(s.q||"").trim().toLowerCase();
    return all.filter(r=>{
        const d=dateOf(r);
        return (!s.scope || s.scope.ids.has(r.pk)) &&
            (!q || (r.title+" "+r.channel_name).toLowerCase().includes(q)) &&
            (skip==="channel" || !s.channel || r.channel_name===s.channel) &&
            (!s.from || d>=s.from) && (!s.to || (d && d<=s.to)) &&
            (skip==="bucket" || !s.bucket || (d>=s.bucket.start && d<=s.bucket.end)) &&
            (skip==="range" || s.range==null || rangeOf(r)===s.range) &&
            (skip==="word" || (s.capture ? s.capture.ids.includes(r.pk) : !s.word || r.words.includes(s.word))) &&
            (skip==="video" || !s.video || s.video===r.pk);
    });
}
function ranked(rows,key) {
    return rows.slice().sort((a,b)=>(measure([b],key)??-1)-(measure([a],key)??-1) || b.views-a.views);
}
function channelValues(rows,key) {
    const grouped=new Map();
    for (const r of rows) {
        if (!r.channel_name) continue;
        if (!grouped.has(r.channel_name)) grouped.set(r.channel_name,[]);
        grouped.get(r.channel_name).push(r);
    }
    return [...grouped].map(([name,items])=>({name,count:items.length,value:measure(items,key)}))
        .filter(c=>c.value!=null).sort((a,b)=>b.value-a.value || a.name.localeCompare(b.name));
}
function timeline(rows,key) {
    const dates=rows.map(dateOf).filter(Boolean).sort();
    if (!dates.length) return [];
    const span=Math.round((Date.parse(dates.at(-1))-Date.parse(dates[0]))/day)+1;
    const step=Math.ceil(span/14);
    const bins=Array.from({length:Math.ceil(span/step)},(_,i)=>{
        const start=offsetDate(dates[0],i*step),end=offsetDate(dates[0],Math.min(span-1,(i+1)*step-1));
        return {start,end,items:[]};
    });
    for (const row of rows) {
        if (dateOf(row)) bins[Math.floor((Date.parse(dateOf(row))-Date.parse(dates[0]))/(day*step))].items.push(row);
    }
    return bins.map(({start,end,items})=>({start,end,count:items.length,value:measure(items,key)}));
}
function insightText(rows,key) {
    if (!rows.length) return [];
    const out=[], best=channelValues(rows,key)[0];
    if (best) {
        const number=show(best.value,key);
        out.push(key==="rate"?best.name+" has the highest interaction rate at "+number+".":
            best.name+" "+(best.count===rows.length?"accounts for ":"leads with ")+number+" "+measures[key].toLowerCase()+".");
    }
    const item=ranked(rows,key==="videos"?"views":key)[0];
    if (rows.length===1) {
        out.push(show(item.likes,"likes")+" likes and "+show(item.comments_count,"comments_count")+" comments on this video.");
    } else if (key==="rate") {
        const result=measure(rows,"rate");
        if (result!=null) out.push("The selection has "+result.toFixed(2)+" likes and comments per 100 views.");
    } else {
        const field=key==="videos"?"views":key, total=measure(rows,field);
        if (total) out.push("The top video accounts for "+(100*item[field]/total).toFixed(1)+"% of "+measures[field].toLowerCase()+".");
    }
    return out;
}

function dashboard() {
    const el=id=>document.getElementById(id);
    const all=JSON.parse(el("pulse-data").textContent), history=JSON.parse(el("pulse-history").textContent);
    const dates=all.map(dateOf).filter(Boolean).sort();
    const query=el("pquery"), channel=el("pchannel"), metric=el("pmetric"), period=el("pperiod");
    const jump=el("pjump"), channelURL=jump.href, changes=el("pevidence").href, brief=el("pbrief").href;
    const root=el("pulse"), regional=root.dataset.market?.length===2;
    const sourceName=(root.dataset.source || "India archive")+(regional?" · Worldwide stats":"");
    const reportLabel=el("toggle-report").textContent;
    el("toggle-report").onclick=()=>{
        const simple=root.classList.toggle("simple");
        el("toggle-report").setAttribute("aria-expanded",String(!simple));
        el("toggle-report").textContent=simple?reportLabel:"Back to trends";
        if (simple) {
            choosePage("summary");
        }
        el("trends").scrollIntoView({block:"start"});
    };
    const names=[...new Set(all.map(r=>r.channel_name).filter(Boolean))].sort();
    names.forEach(c=>channel.add(new Option(c,c)));
    const empty={q:"",channel:"",period:"0",from:"",to:"",word:"",capture:null,range:null,bucket:null,video:null,scope:null};
    for (const item of document.querySelectorAll("#landing :is([data-channel],[data-video],[data-topic])")) {
        item.onclick=()=>{
            const selection=item.dataset.channel?{channel:item.dataset.channel}:
                item.dataset.topic?{word:item.dataset.topic}:{video:Number(item.dataset.video)};
            const data=item.closest("[data-scope]").dataset;
            const ids=new Set(data.scope.split(",").map(Number));
            const scope=!selection.video && ids.size<all.length?{ids,label:data.label}:null;
            termKey=selection.word||"";
            highlighted=null;
            update({...empty,...selection,scope});
            choosePage("summary");
            el("toggle-report").click();
            el("toggle-report").focus({preventScroll:true});
        };
    }
    let s={...empty}, page="summary", key="views", rows=[], pageIndex=0, sortKey="views", desc=true;
    let termKey="", highlighted=null, exportBusy=false;
    const prev=[], perPage=12;
    const node=(tag,text="",cls="")=>{
        const n=document.createElement(tag);
        n.textContent=text;
        if (cls) n.className=cls;
        return n;
    };
    const button=(text,action,cls="")=>{
        const b=node("button",text,cls);
        b.type="button";
        b.onclick=action;
        return b;
    };
    const anchor=(text,url)=>{
        const a=node("a",text);
        a.href=url;
        return a;
    };
    const svg=(tag,attrs)=>{
        const o=document.createElementNS("http://www.w3.org/2000/svg",tag);
        for (const [k,v] of Object.entries(attrs)) o.setAttribute(k,String(v));
        return o;
    };
    const clicked=(b,active)=>b.setAttribute("aria-pressed",String(active));
    function update(change,remember=true) {
        if (remember) {
            prev.push(s);
            if (prev.length>30) prev.shift();
        }
        s={...s,video:null,...change};
        pageIndex=0;
        render();
    }
    function tags() {
        const list=[];
        if (s.scope) list.push([s.scope.label,{scope:null}]);
        if (s.q) list.push(["Search “"+s.q+"”",{q:""}]);
        if (s.channel) list.push([s.channel,{channel:""}]);
        if (s.from||s.to) list.push([(s.from||"Start")+" – "+(s.to||"Latest"),{period:"0",from:"",to:""}]);
        if (s.bucket) list.push([s.bucket.start+(s.bucket.end!==s.bucket.start?" – "+s.bucket.end:""),{bucket:null}]);
        if (s.range!=null) list.push([ranges[s.range].name+" views",{range:null}]);
        if (s.word) list.push([s.word+(s.capture?" · "+s.capture.label:""),{word:"",capture:null}]);
        if (s.video) list.push([all.find(r=>r.pk===s.video)?.title||"Video",{video:null}]);
        return list;
    }
    function choosePage(next) {
        page=next;
        for (const b of el("ppages").children) {
            clicked(b,b.dataset.page===page);
            el("p"+b.dataset.page).hidden=b.dataset.page!==page || (!rows.length && page!=="topics");
        }
        el("pempty").hidden=!!rows.length || page==="topics";
    }
    for (const b of el("ppages").children) b.onclick=()=>choosePage(b.dataset.page);
    el("pshowall").onclick=()=>{if(root.classList.contains("simple")) el("toggle-report").click();choosePage("table");el("ppages").scrollIntoView({block:"start"});};
    query.oninput=()=>update({q:query.value},!s.q || !query.value);
    channel.onchange=()=>update({channel:channel.value});
    period.onchange=()=>{
        const next=period.value;
        const to=next!=="0" && dates.length?dates.at(-1):"";
        const from=to?(next==="custom"?dates[0]:offsetDate(to,1-Number(next))):"";
        update({period:next,from,to,bucket:null});
    };
    for (const id of ["pfrom","pto"]) el(id).onchange=()=>{
        const from=el("pfrom").value,to=el("pto").value;
        if (from && to && from>to) {
            el("pstatus").textContent="Choose an end date on or after the start date.";
            el(id).value=id==="pfrom"?s.from:s.to;
        } else update({from,to,bucket:null});
    };
    el("preset").onclick=el("pclear").onclick=()=>{termKey="";highlighted=null;update(empty);};
    el("pundo").onclick=()=>{if(prev.length){s=prev.pop();pageIndex=0;render();}};
    function changeMeasure(next) {
        key=sortKey=next;
        if (sortKey==="videos") sortKey="upload_date";
        desc=true;
        pageIndex=0;
        render();
    }
    metric.onchange=()=>changeMeasure(metric.value);
    function selectTerm(w) {
        termKey=w;
        highlighted=null;
        update({word:s.word===w && !s.capture?"":w,capture:null});
    }
    function selectVideo(r) {
        update({video:s.video===r.pk?null:r.pk});
    }
    function kpis() {
        const colors=["#b599ff","#68e1ca","#80baff","#ffbb82","#e59cdb"];
        el("pkpis").replaceChildren(...Object.entries(measures).map(([field,name],i)=>{
            const n=measure(rows,field);
            const b=button("",()=>{changeMeasure(field);el("pkpis").children[i].focus({preventScroll:true});},"kpi");
            b.title=show(n,field)+" "+name.toLowerCase()+" · Show in charts";
            b.dataset.metric=field;
            b.style.setProperty("--tone",colors[i]);
            clicked(b,key===field);
            const label=node("span",name);
            label.prepend(node("i"));
            const total=node("strong",show(n,field,true));
            let note;
            if (field==="videos") {
                const count=new Set(rows.map(r=>r.channel_name).filter(Boolean)).size;
                note=count+(count===1?" channel":" channels");
            }
            else if (field==="rate") note="Interactions per 100 views";
            else {
                const counted=rows.filter(row=>Number.isFinite(row[field])).length;
                note=!rows.length?"No videos":counted<rows.length?counted+" of "+rows.length+" measured":
                    shortNum.format(Math.round(n/counted))+" per video";
                if (counted<rows.length) b.title+=" · "+note;
            }
            b.append(label,total,node("small",note));
            return b;
        }));
    }
    function bars(id,items,selected,action,field) {
        const chart=el(id);
        const max=Math.max(1,...items.map(d=>d.value));
        if (!items.length) {chart.replaceChildren(node("p","No results for this selection.","psub"));return;}
        chart.replaceChildren(...items.map(d=>{
            const b=button("",()=>action(d),"pbar");
            b.title=d.name+" · "+show(d.value,field);
            clicked(b,selected(d));
            b.style.setProperty("--bar",(100*d.value/max)+"%");
            b.append(node("span",d.name),node("i"),node("b",show(d.value,field,true)));
            return d.row?VideoLinks.beside(b,d.row):b;
        }));
    }
    function drawTimeline() {
        const list=timeline(selectRows(all,s,"bucket"),key);
        const plot=el("pdaily"), detail=el("pdaily-read");
        el("pdaily-label").textContent=measures[key]+" by publish date";
        plot.replaceChildren();detail.textContent="";
        el("pdaily-note").textContent=key==="videos"?"Videos published in each period":"Recorded "+measures[key].toLowerCase()+" for videos published in each period";
        if (!list.length) {plot.textContent="No publish dates available.";return;}
        const max=Math.max(...list.map(p=>p.value||0),1);
        const step=Math.pow(10,Math.floor(Math.log10(max)));
        const ceiling=Math.ceil(max/step*2)*step/2;
        const at=i=>(i+0.5)/list.length*100;
        const high=d=>100-100*(d.value||0)/ceiling;
        const graph=svg("svg",{viewBox:"0 0 1000 100",preserveAspectRatio:"none","aria-hidden":"true"});
        const fill=svg("linearGradient",{id:"pglow",x1:"0",x2:"0",y1:"0",y2:"1"});
        fill.append(svg("stop",{offset:0,"stop-color":"#a88bff","stop-opacity":0.48}),svg("stop",{offset:1,"stop-color":"#a88bff","stop-opacity":0.03}));
        graph.append(fill);
        const coords=list.map((p,i)=>at(i)*10+","+high(p));
        if (list.length>1 && key!=="rate") graph.append(svg("polygon",{points:at(0)*10+",100 "+coords.join(" ")+" "+at(list.length-1)*10+",100",fill:"url(#pglow)"}));
        for(let i=1;i<list.length;i++) {
            if (list[i].value!=null && list[i-1].value!=null) graph.append(svg("polyline",{points:coords[i-1]+" "+coords[i]}));
        }
        plot.append(graph);
        for (let i=0;i<=4;i++) {
            const label=node("span",key==="rate"?+(ceiling*i/4).toFixed(1)+"%":shortNum.format(ceiling*i/4),"ptick");
            label.style.bottom=i*25+"%";
            plot.append(label);
        }
        list.forEach((d,i)=>{
            const b=button("",()=>update({bucket:s.bucket?.start===d.start && s.bucket?.end===d.end?null:{start:d.start,end:d.end}}),"ppoint");
            const range=dayText(d.start)+(d.start===d.end?"":" – "+dayText(d.end));
            const caption=range+" · "+d.count+" video"+(d.count===1?"":"s")+(key==="videos"?"":" · "+show(d.value,key)+" "+measures[key].toLowerCase());
            b.disabled=!d.count;
            b.style.setProperty("--top",high(d)+"%");
            b.style.width=100/list.length+"%";
            b.style.left=100*i/list.length+"%";
            b.setAttribute("aria-label",caption);
            b.title=caption;
            b.onmouseenter=b.onfocus=()=>{detail.textContent=caption;};
            clicked(b,!!s.bucket && s.bucket.start===d.start && d.end===s.bucket.end);
            if (d.value!=null) b.append(node("i"));
            if(i%Math.ceil(list.length/5)===0) b.append(node("span",dayText(d.start)));
            plot.append(b);
            if (s.bucket?.start===d.start || (!s.bucket && d.count)) detail.textContent=caption;
        });
    }
    function reach() {
        const options=selectRows(all,s,"range");
        const ring=svg("svg",{viewBox:"0 0 120 120","aria-hidden":"true"});
        const palette=node("div","","plegend"),figure=node("div","","pring");
        const summary=node("div");
        summary.append(node("strong",String(rows.length)),node("span",rows.length===1?"video":"videos"));
        figure.append(ring,summary);
        let position=0;
        ranges.forEach((band,i)=>{
            const count=options.filter(r=>rangeOf(r)===i).length;
            const share=options.length?count/options.length*100:0;
            const toggle=()=>update({range:s.range===i?null:i});
            const entry=button("",toggle);
            entry.style.setProperty("--swatch",band.color);
            entry.append(node("i"),node("span",band.name),node("b",String(count)));
            entry.title=band.name+" views · "+share.toFixed(1)+"% of videos";
            clicked(entry,s.range===i);
            entry.disabled=!count;
            palette.append(entry);
            if(!count) return;
            const length=share===100?100:Math.max(share*0.85,share-0.7);
            const arc=svg("circle",{cx:60,cy:60,r:47,pathLength:100,transform:"rotate(-90 60 60)",
                stroke:band.color,"stroke-width":s.range===i?21:17,fill:"none","stroke-dasharray":length+" "+(100-length),
                "stroke-dashoffset":-position,opacity:s.range==null||s.range===i?1:0.25});
            const name=svg("title",{});name.textContent=entry.title;
            arc.append(name);
            arc.onclick=toggle;
            ring.append(arc);
            position+=share;
        });
        el("pring").replaceChildren(figure,palette);
    }
    function leaders() {
        const byChannel=channelValues(selectRows(all,s,"channel"),key);
        const top=byChannel.slice(0,6);
        if (s.channel && !top.some(d=>d.name===s.channel)) {
            const pick=byChannel.find(d=>d.name===s.channel);
            if (pick) top.splice(5,1,pick);
        }
        el("pchannelmetric").textContent=measures[key];
        bars("pchannelbars",top,d=>d.name===s.channel,d=>update({channel:d.name===s.channel?"":d.name}),key);
        const options=selectRows(all,s,"word");
        const counts=frequencies(options);
        const keywords=[...counts].sort((a,b)=>b[1]-a[1]).map(([name,value])=>({name,value}));
        const popular=keywords.slice(0,5);
        if(s.word && !popular.some(d=>d.name===s.word) && counts.has(s.word))
            popular.splice(4,1,{name:s.word,value:counts.get(s.word)});
        bars("pwords",popular,d=>d.name===s.word,d=>selectTerm(d.name),"videos");
        const movers=risingTopics(history,counts);
        const picks=movers.length?movers:popular.slice(0,3).map(d=>({key:d.name,count:d.value}));
        el("pquick").hidden=!picks.length;
        el("pquick-label").textContent=movers.length?"Rising in India":"Explore keywords";
        el("pquick-items").replaceChildren(...picks.map(d=>{
            const b=button(d.key,()=>selectTerm(d.key));
            clicked(b,d.key===s.word);
            b.append(node("span",d.count?d.count+" videos":+d.start.toFixed(1)+"% → "+(+d.end.toFixed(1))+"%"));
            b.title=d.count?"Filter by keyword":"Share of titles on the last two India lists";
            return b;
        }));
        const field=key==="videos"?"views":key;
        const context=ranked(selectRows(all,s,"video"),field);
        const visible=context.slice(0,5);
        const focus=context.find(r=>r.pk===s.video);
        if (focus && !visible.includes(focus)) visible.splice(4,1,focus);
        el("pranks-label").textContent="Top videos by "+measures[field].toLowerCase();
        bars("pranks",visible.map(r=>({row:r,name:r.title,value:measure([r],field)})).filter(d=>d.value!=null),
            d=>d.row.pk===s.video,d=>selectVideo(d.row),field);
        const insight=el("pinsight");
        insight.replaceChildren(...insightText(rows,key).map(t=>node("p",t)));
        const complete=rows.filter(r=>[r.views,r.likes,r.comments_count].every(Number.isFinite));
        const unusual=anomaly(complete);
        if (unusual) {
            const action=button("See the standout video →",()=>selectVideo(unusual.row),"plink");
            action.title=unusual.row.title;
            const feature=unusual.feature==="comments"?"comments_count":unusual.feature;
            const values=complete.map(r=>r[feature]).sort((a,b)=>a-b);
            const middle=Math.floor(values.length/2);
            const median=(values[middle]+values[Math.floor((values.length-1)/2)])/2;
            const channelName=unusual.row.channel_name;
            const who=channelName?"A video from "+channelName:"One video";
            insight.append(node("p",who+" has "+show(unusual.row[feature],feature)+" "+unusual.feature+
                " compared with a median of "+show(median,feature)+"."),action);
        } else if(rows.length) {
            insight.append(button("Ask about these results →",()=>{
                if(el("ask-body").hidden) el("ask-toggle").click();
                el("ask-input").focus();
            },"plink"));
        }
        const seed=focus||context[0];
        const matches=el("pmatches");
        matches.replaceChildren();
        if (seed) {
            const card=(label,r)=>{
                const box=node("div");
                box.append(node("small",label),anchor(r.title+" ↗",r.url));
                if (root.dataset.market) {
                    box.lastChild.target="_blank";
                    box.lastChild.rel="noopener noreferrer";
                }
                VideoLinks.append(box,r);
                matches.append(box);
            };
            card(focus?"Selected video":"Leading video",seed);
            for (const m of related(context,seed,frequencies(context))) card(Math.round(100*m.score)+"% title similarity",m.row);
        }
        drawHistory(keywords,movers);
    }
    function drawHistory(keywords,movers) {
        const term=el("pterm");
        if (s.word) termKey=s.word;
        else if (!keywords.some(d=>d.name===termKey)) termKey=movers[0]?.key ||
            keywords.find(d=>history.some(h=>Object.hasOwn(h.counts,d.name)))?.name || keywords[0]?.name;
        el("pmomentum").hidden=!termKey||!history.length;
        el("pnodata").hidden=!el("pmomentum").hidden;
        el("pcapture").replaceChildren();
        if (el("pmomentum").hidden) return;
        term.replaceChildren(...keywords.map(d=>new Option(d.name,d.name)));
        if (![...term.options].some(opt=>opt.value===termKey)) term.add(new Option(termKey,termKey));
        term.value=termKey;
        term.onchange=()=>{termKey=term.value;highlighted=null;update({word:termKey,capture:null});};
        const series=topicSeries(history,termKey), shares=series.map(d=>d.share);
        const peak=Math.max(5,Math.ceil(Math.max(...shares)/5)*5), chart=el("ptrend");
        const coords=i=>series.length===1?50:i*100/(series.length-1);
        const y=i=>100-shares[i]*100/peak;
        const graph=svg("svg",{viewBox:"0 0 1000 100",preserveAspectRatio:"none","aria-hidden":"true"});
        const points=series.map((_,i)=>coords(i)*10+","+y(i)).join(" ");
        if (series.length>1) graph.append(svg("polygon",{points:"0,100 "+points+" 1000,100",fill:"#a084ff29"}),svg("polyline",{points}));
        chart.replaceChildren(graph,node("small","0%"),node("small",peak+"%"));
        const index=s.capture?series.findIndex(p=>p.id===s.capture.id):highlighted??series.length-1;
        function choose(i) {
            const p=series[i];
            highlighted=i;
            if (s.capture?.id===p.id) {update({capture:null,word:""});return;}
            const ids=Object.hasOwn(p.matches||{},termKey)?p.matches[termKey]:[];
            update({word:termKey,capture:{ids,label:p.label,id:p.id}});
        }
        series.forEach((d,i)=>{
            const point=button("",()=>choose(i));
            point.style.left=coords(i)+"%";
            point.style.top=y(i)+"%";
            point.title=d.label+" · "+d.count+" of "+d.size+" titles · "+d.share.toFixed(1)+"%";
            point.setAttribute("aria-label",point.title);
            clicked(point,index===i);
            if (index===i) el("pdate").textContent=point.title;
            chart.append(point);
        });
        const point=series[index];
        el("pevidence").href=changes+"?"+new URLSearchParams({snapshot:point.id,term:termKey});
        el("pback").disabled=index===0; el("pnext").disabled=index===series.length-1;
        el("pback").onclick=()=>choose(index-1); el("pnext").onclick=()=>choose(index+1);
        el("pbrief").href=brief+"?"+new URLSearchParams({question:'Compare the history and videos for keyword "'+termKey+'"'});
        const forecast=estimate(shares), result=el("pestimate");
        if (forecast) result.replaceChildren(node("strong",forecast.predicted.toFixed(1)+"%"),
            node("span","of titles may mention “"+termKey+"”"),
            node("p","Average forecast error over the last 3 checks was "+forecast.error.toFixed(1)+" percentage points."));
        else result.replaceChildren(node("p","We need 8 updates and 3 appearances to make an estimate."),
            node("small",shares.length+" updates · "+shares.filter(v=>v>0).length+" appearances"));
        if (s.capture || s.word) {
            el("pcapture").append(node("p",rows.length?rows.length+" matching video"+(rows.length===1?"":"s")+" in the current selection.":"No matching videos in the current selection. Clear the filter or choose another update."));
            if(rows.length) el("pcapture").append(button("View matching videos →",()=>choosePage("table"),"plink"));
        }
    }
    const columns={title:"Video",channel_name:"Channel",upload_date:"Published",views:"Views",likes:"Likes",comments_count:"Comments",rate:"Interaction rate"};
    function table() {
        const keys=Object.keys(columns);
        el("pcolumns").replaceChildren(...keys.map(k=>{
            const th=node("th");
            const current=k===sortKey;
            if (current) th.setAttribute("aria-sort",desc?"descending":"ascending");
            th.append(button(columns[k]+(current?(desc?" ↓":" ↑"):""),()=>{
                desc=current?!desc:!["title","channel_name"].includes(k);
                sortKey=k;pageIndex=0;table();
                el("pcolumns").children[keys.indexOf(k)].firstChild.focus({preventScroll:true});
            }));
            return th;
        }));
        const val=r=>sortKey==="rate"?measure([r],"rate"):r[sortKey];
        const sorted=rows.slice().sort((a,b)=>{
            const l=val(a),r=val(b);
            if (l==null || r==null) return Number(l==null)-Number(r==null);
            return (desc?-1:1)*(typeof l==="number"?l-r:String(l).localeCompare(r));
        });
        const start=pageIndex*perPage;
        el("prows").replaceChildren(...sorted.slice(start,start+perPage).map(r=>{
            const tr=node("tr");
            for(const k of keys) {
                const td=node("td");
                if(k==="title") {
                    const title=button(r.title,()=>selectVideo(r));
                    title.title=r.title;
                    clicked(title,s.video===r.pk);
                    td.append(title);
                    if (!root.dataset.market) {
                        const link=anchor("↗",r.url);
                        link.setAttribute("aria-label","Open analytics for "+r.title);
                        td.append(link);
                    }
                    VideoLinks.append(td,r,true);
                } else if(k==="channel_name") td.textContent=r[k];
                else if(k==="upload_date") td.textContent=dateOf(r)||"—";
                else td.textContent=show(measure([r],k),k);
                tr.append(td);
            }
            return tr;
        }));
        el("pposition").textContent=(start+1)+"–"+Math.min(start+perPage,rows.length)+" of "+rows.length;
        el("pprev").disabled=!pageIndex;
        el("pnextpage").disabled=start+perPage>=rows.length;
    }
    el("pprev").onclick=()=>{pageIndex--;table();};
    el("pnextpage").onclick=()=>{pageIndex++;table();};

    function render() {
        rows=ranked(selectRows(all,s),key==="videos"?"views":key);
        query.value=s.q;channel.value=s.channel;metric.value=key;period.value=s.period;
        el("pdates").hidden=s.period!=="custom";el("pfrom").value=s.from;el("pto").value=s.to;
        const selected=channel.value && all.find(row=>row.channel_name===channel.value);
        jump.href=selected?.channel_id?channelURL+"#lookup="+selected.channel_id:
            channel.value?channelURL+"?"+new URLSearchParams({channel:channel.value}):
            root.dataset.market?channelURL+"#countries="+encodeURIComponent(root.dataset.market):channelURL;
        el("pjump-label").textContent=channel.value?"View channel":root.dataset.market?"Browse channels":"Channel analytics";
        el("pscope").textContent=(rows.length===all.length ? all.length+" recent" : rows.length+" of "+all.length)+(all.length===1?" video":" videos");
        el("ptags").replaceChildren(...tags().map(([text,removal])=>{
            const b=button(text+"  ×",()=>update({video:s.video,...removal}));
            b.title="Remove "+text;
            return b;
        }));
        el("pundo").hidden=!prev.length;
        root.classList.toggle("has-channel",!!channel.value);
        el("pstatus").textContent="";
        el("pexport").disabled=!rows.length;
        el("ppdf").disabled=exportBusy||!rows.length;
        kpis();choosePage(page);drawTimeline();reach();leaders();table();
        window.TrendChat?.update({
            source:all,name:s.channel||"YouTube "+sourceName,overview:true,dataset:"Selected videos",
            filters:[s,key],focus:s.video?rows[0]:null,
            focusRow(row){update({video:row?.pk||null});},
            metric:key==="comments_count"?"comments":key==="videos"?"views":key,
            rows:rows.map(r=>({...r,comments:r.comments_count,date:dateOf(r)}))
        });
    }
    function download(bytes,type,name) {
        const a=anchor("",URL.createObjectURL(new Blob([bytes],{type})));
        a.download="TrendPulse-"+name;
        document.body.append(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }
    el("pexport").onclick=()=>{
        const keys=["title","channel_name","upload_date","views","likes","comments_count","youtube_url"];
        if (!root.dataset.market) keys.push("analytics_url");
        const header=keys.map(k=>regional && k==="views"?"worldwide_views":k);
        const csv=[header.join(","),...rows.map(r=>keys.map(k=>csvCell(k==="youtube_url"?VideoLinks.watch(r):
            k==="analytics_url"?new URL(r.url,location.origin).href:r[k])).join(","))];
        download("\uFEFF"+csv.join("\r\n"),"text/csv;charset=utf-8","selection.csv");
    };
    el("ppdf").onclick=async()=>{
        if (exportBusy||!rows.length) return;
        exportBusy=true;
        el("ppdf").disabled=true;
        const start=rows;
        el("pstatus").textContent="Preparing your report…";
        try {
            const bytes=await PulseReport.create({
                key,region:sourceName,coverage:root.dataset.coverage,metric:measures[key],updated:el("pupdated")?.textContent||"",
                filters:tags().map(t=>t[0]),stats:Object.keys(measures).map(k=>[measures[k],show(measure(rows,k),k)]),
                timeline:timeline(rows,key),channels:channelValues(rows,key).slice(0,6),
                insights:insightText(rows,key),videos:rows.slice(0,8)
            },el("ppdf").dataset.library);
            if (start!==rows) {el("pstatus").textContent="Selection changed. Download again to use the latest filters.";return;}
            download(bytes,"application/pdf",(root.dataset.market||"India")+"-report.pdf");
            el("pstatus").textContent="";
        } catch {el("pstatus").textContent="The report could not be created. Try again or download the CSV.";}
        finally {exportBusy=false;el("ppdf").disabled=!rows.length;}
    };
    render();
    el("pboard").hidden=false;
}

if (typeof module!=="undefined") module.exports={frequencies,related,anomaly,csvCell,topicSeries,estimate,risingTopics,measure,selectRows,rangeOf,ranked,timeline,channelValues,insightText};
else dashboard();
