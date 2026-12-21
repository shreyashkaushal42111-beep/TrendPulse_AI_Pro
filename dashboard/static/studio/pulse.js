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

function dashboard() {
    const el = id => document.getElementById(id);
    const all = JSON.parse(el("pulse-data").textContent);
    const history = JSON.parse(el("pulse-history").textContent);
    const query = el("pquery"), channel = el("pchannel"), metric = el("pmetric");
    const fmt = new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});
    const node = (tag,text) => {
        const element = document.createElement(tag);
        element.textContent = text;
        return element;
    };
    const link = row => {
        const a = node("a",row.title + " ↗");
        a.href = row.url;
        return a;
    };
    for (const c of [...new Set(all.map(r => r.channel_name))].sort())
        if (c) channel.add(new Option(c,c));

    const term = el("pterm");
    const jump = el("pjump"), creatorsURL = jump.href;
    const baseChanges = el("pevidence").href, baseBrief = el("pbrief").href;
    function plot(keyword) {
        const series = topicSeries(history,keyword);
        const shares = series.map(s => s.share);
        const ceiling = Math.max(5, Math.ceil(Math.max(...shares)/5)*5);
        const chart = el("ptrend");
        const svg = name => document.createElementNS("http://www.w3.org/2000/svg",name);
        const graph = svg("svg");
        graph.setAttribute("viewBox","0 0 1000 100");
        graph.setAttribute("preserveAspectRatio","none");
        graph.setAttribute("aria-hidden","true");
        const x = i => series.length === 1 ? 50 : 100*i/(series.length-1);
        const y = i => 100*(1-shares[i]/ceiling);
        const points = series.map((_,i) => [10*x(i), y(i)].join(",")).join(" ");
        if (series.length > 1) {
            const area = svg("polygon"), line = svg("polyline");
            area.setAttribute("points","0,100 "+points+" 1000,100");
            line.setAttribute("points",points);
            graph.append(area,line);
        }
        const low = node("small","0%"), high = node("small",ceiling+"%");
        chart.replaceChildren(graph,low,high);
        const dots = series.map((sample,i) => {
            const button = node("button","");
            button.style.left = x(i)+"%";
            button.style.top = y(i)+"%";
            button.title = sample.label+" · "+sample.count+" of "+sample.size+" titles · "+sample.share.toFixed(1)+"%";
            button.setAttribute("aria-label",button.title);
            button.onclick = () => highlight(i);
            chart.append(button);
            return button;
        });
        function highlight(index) {
            dots.forEach((dot,i) => dot.setAttribute("aria-pressed",String(i===index)));
            el("pdate").textContent = dots[index].title;
            el("pevidence").href = baseChanges+"?"+new URLSearchParams({snapshot:series[index].id,term:keyword});
            el("pback").disabled = index===0;
            el("pnext").disabled = index===series.length-1;
            el("pback").onclick = () => highlight(index-1);
            el("pnext").onclick = () => highlight(index+1);
        }
        highlight(series.length-1);
        el("pbrief").href = baseBrief+"?"+new URLSearchParams({
            question:'Compare the history and videos for keyword "'+keyword+'"'
        });
        const forecast = estimate(shares);
        const result = el("pestimate");
        if (!forecast) {
            result.replaceChildren(node("p","We need 8 updates and at least 3 appearances to estimate this topic’s next share."),
                node("small",shares.length+" updates · "+shares.filter(v=>v>0).length+" appearances"));
            return;
        }
        result.replaceChildren(node("strong",forecast.predicted.toFixed(1)+"%"),
            node("span","of titles may mention “"+keyword+"”"),
            node("p","Our last 3 estimates were off by "+forecast.error.toFixed(1)+" percentage points on average."));
    }
    term.onchange = () => plot(term.value);

    let word = "", focus = null, rows = [];
    function bar(name, value, maximum, selected, action) {
        const b = node("button","");
        b.className = "pbar";
        b.title = name + " · " + value.toLocaleString("en");
        b.setAttribute("aria-pressed",String(selected));
        b.style.setProperty("--width",100 * value / (maximum || 1) + "%");
        b.append(node("span",name),node("b",fmt.format(value)));
        b.onclick = action;
        return b;
    }

    function render(refreshTrend = true) {
        jump.href = channel.value ? creatorsURL+"?"+new URLSearchParams({channel:channel.value}) : creatorsURL;
        el("pjump-label").textContent = channel.value ? "View this channel" : "Channel analytics";
        const q = query.value.trim().toLowerCase();
        const base = all.filter(r => (!channel.value || r.channel_name === channel.value)
            && (r.title+" "+r.channel_name).toLowerCase().includes(q));
        const counts = frequencies(base);
        if (!counts.has(word)) word = "";
        const key = metric.value;
        rows = base.filter(r => !word || r.words.includes(word)).sort((a,b) => b[key]-a[key]);
        window.TrendChat?.update({
            source:all, name:channel.value || "YouTube India", overview:true,
            dataset:"India archive", filters:[channel.value,q,word], focus,
            focusRow(row) {
                focus=row ? rows.find(r=>r.pk===row.pk) : null;
                render(false);
            },
            metric:key==="comments_count"?"comments":key,
            rows:(focus && rows.includes(focus) ? [focus] : rows).map(r=>({
                ...r, comments:r.comments_count, date:r.upload_date?.slice(0,10) || ""
            }))
        });
        const sum = k => rows.reduce((s,r) => s+r[k],0);
        const views = sum("views"), interactions = sum("likes")+sum("comments_count");
        el("pscope").textContent = rows.length+" of "+all.length+" recent videos"+
            (word ? " · Showing “"+word+"” · Reset to clear" : "");
        el("pexport").disabled = !rows.length;
        const stats = [["Videos",rows.length],["Channels",new Set(rows.map(r=>r.channel_name)).size],
            ["Recorded views",fmt.format(views)],["Interaction rate",views ? (100*interactions/views).toFixed(2)+"%" : "—"]];
        el("pkpis").replaceChildren(...stats.map(([label,value]) => {
            const box = node("div","");
            box.append(node("small",label),node("strong",value));
            return box;
        }));
        const keywords = [...counts].sort((a,b) => b[1]-a[1]);
        const top = keywords.slice(0,5);
        if (refreshTrend) {
            const movers = risingTopics(history,counts);
            const picks = movers.length ? movers : top.slice(0,3).map(([key,count])=>({key,count}));
            el("pquick").hidden = !picks.length;
            el("pquick-label").textContent = movers.length ? "Rising in India" : "Top keywords";
            el("pquick-items").replaceChildren(...picks.map(({key,start,end,count},index)=>{
                const item = node("button",key);
                item.type = "button";
                item.setAttribute("aria-pressed",String(word===key));
                const show = n=>Number(n.toFixed(1))+"%";
                item.append(node("span",count ? count+(count===1?" video":" videos") : show(start)+" → "+show(end)));
                item.title = count ? "Filter by "+key : "Share of titles on the previous and latest India lists. Click to filter.";
                item.onclick=()=>{
                    word = word===key ? "" : key;
                    focus = null;
                    render();
                    el("pquick-items").children[index]?.focus({preventScroll:true});
                };
                return item;
            }));
            el("pmomentum").hidden = !top.length || !history.length;
            if (top.length && history.length) {
                term.replaceChildren(...keywords.map(([w])=> new Option(w,w)));
                const latest = history.at(-1).counts;
                term.value = word || movers[0]?.key || keywords.find(([k])=>Object.hasOwn(latest,k))?.[0] || top[0][0];
                plot(term.value);
            }
        }
        el("pwords").replaceChildren(...top.map(([w,n],idx) => bar(w,n,top[0][1],w===word,()=>{
            word = word===w ? "" : w;
            focus = null;
            render();
            el("pwords").children[idx].focus({preventScroll:true});
        })));
        if (!top.length) el("pwords").append(node("p","No keywords in this selection."));
        const ranks = el("pranks"), insight = el("pinsight"), matches = el("pmatches");
        ranks.replaceChildren();
        matches.replaceChildren();
        matches.hidden = !rows.length;
        if (!rows.length) {
            insight.textContent = "No matching videos. Clear the filters to start again.";
            return;
        }
        const seed = rows.includes(focus) ? focus : rows[0];
        const inspect = r => {focus=r; render(false);};
        const leaders = rows.slice(0,5);
        for (const r of leaders)
            ranks.append(bar(r.title,r[key],rows[0][key],r===seed,()=>{
                inspect(r);
                ranks.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
                matches.scrollIntoView({block:"nearest"});
            }));
        const total = sum(key);
        const label = metric.selectedOptions[0].text.toLowerCase();
        insight.replaceChildren(node("p",total ? rows[0].channel_name+"'s leading video accounts for "+
            (100*rows[0][key]/total).toFixed(1)+"% of selected "+label+"." : "No recorded "+label+" in this selection."));
        const unusual = anomaly(rows);
        if (unusual) {
            const action = node("button","See this video ↓");
            action.onclick = () => {inspect(unusual.row); matches.scrollIntoView({block:"nearest"});};
            insight.append(node("small","WHAT STANDS OUT"),
                node("p","One video from "+unusual.row.channel_name+" stands out. Its "+unusual.feature+
                    " are "+unusual.direction+" the typical level for these videos."), action);
        } else insight.append(node("p", rows.length<10 ? "Select at least 10 videos to spot unusual results." : "No video stands out in this selection."));
        function card(title,row) {
            const box = node("div","");
            box.append(node("small",title),link(row));
            matches.append(box);
        }
        card("Selected video · "+fmt.format(seed[key])+" "+label,seed);
        const suggestions = related(rows,seed,frequencies(rows));
        for (const m of suggestions)
            card(Math.round(100*m.score)+"% match · "+m.common.slice(0,2).join(", "),m.row);
        if (!suggestions.length) matches.append(node("small","No other titles share keywords. Try a wider selection."));
    }
    metric.onchange = () => {focus=null; render(false);};
    query.oninput = channel.onchange = () => {word=""; focus=null; render();};
    el("preset").onclick = () => {
        query.value = channel.value = word = "";
        metric.value = "views";
        focus = null;
        render();
    };
    el("pexport").onclick = () => {
        const keys = ["title","channel_name","upload_date","views","likes","comments_count","url"];
        const csv = [keys.join(","),...rows.map(r => keys.map(k => csvCell(k==="url" ? location.origin+r.url : r[k])).join(","))];
        const a = node("a","");
        a.href = URL.createObjectURL(new Blob(["\uFEFF"+csv.join("\r\n")],{type:"text/csv;charset=utf-8"}));
        a.download = "trendpulse-selection.csv";
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    render();
    el("pboard").hidden = false;
}

if (typeof module !== "undefined") module.exports = {frequencies,related,anomaly,csvCell,topicSeries,estimate,risingTopics};
else dashboard();
