"use strict";

const excluded = new Set("the and for with new full official video videos shorts youtube latest from this that".split(" "));
function prepare(row) {
    const words = row.title.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    return {...row, words: [...new Set(words.filter(w => w.length >= 3 && !excluded.has(w)))]};
}

function frequencies(rows) {
    const counts = new Map();
    for (const row of rows) for (const word of row.words)
        counts.set(word, (counts.get(word) || 0) + 1);
    return counts;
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
    const all = JSON.parse(el("pulse-data").textContent).map(prepare);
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

    function render() {
        const q = query.value.trim().toLowerCase();
        const base = all.filter(r => (!channel.value || r.channel_name === channel.value)
            && (r.title+" "+r.channel_name).toLowerCase().includes(q));
        const counts = frequencies(base);
        if (!counts.has(word)) word = "";
        const key = metric.value;
        rows = base.filter(r => !word || r.words.includes(word)).sort((a,b) => b[key]-a[key]);
        const sum = k => rows.reduce((s,r) => s+r[k],0);
        const views = sum("views"), interactions = sum("likes")+sum("comments_count");
        el("pscope").textContent = rows.length+" of "+all.length+" recent videos"+
            (word ? " · Keyword: "+word+" · Select again to clear" : "");
        el("pexport").disabled = !rows.length;
        const stats = [["Videos",rows.length],["Channels",new Set(rows.map(r=>r.channel_name)).size],
            ["Recorded views",fmt.format(views)],["Interaction rate",views ? (100*interactions/views).toFixed(2)+"%" : "—"]];
        el("pkpis").replaceChildren(...stats.map(([label,value]) => {
            const box = node("div","");
            box.append(node("small",label),node("strong",value));
            return box;
        }));
        const top = [...counts].sort((a,b) => b[1]-a[1]).slice(0,5);
        el("pwords").replaceChildren(...top.map(([w,n]) => bar(w,n,top[0][1],w===word,()=>{
            word = word===w ? "" : w;
            focus = null;
            render();
        })));
        const ranks = el("pranks"), insight = el("pinsight"), matches = el("pmatches");
        ranks.replaceChildren();
        matches.replaceChildren();
        matches.hidden = !rows.length;
        if (!rows.length) {
            insight.textContent = "No matching videos. Clear the filters to start again.";
            return;
        }
        const seed = rows.includes(focus) ? focus : rows[0];
        const inspect = r => {focus=r; render();};
        const leaders = rows.slice(0,5);
        if (!leaders.includes(seed)) leaders[4] = seed;
        for (const r of leaders)
            ranks.append(bar(r.title,r[key],rows[0][key],r===seed,()=>inspect(r)));
        const total = sum(key);
        const label = metric.selectedOptions[0].text.toLowerCase();
        insight.replaceChildren(node("p",total ? rows[0].channel_name+"'s leading video accounts for "+
            (100*rows[0][key]/total).toFixed(1)+"% of selected "+label+"." : "No recorded "+label+" in this selection."));
        const unusual = anomaly(rows);
        if (unusual) {
            const action = node("button","Inspect outlier ↓");
            action.onclick = () => {inspect(unusual.row); matches.scrollIntoView({block:"nearest"});};
            insight.append(node("small","NEAREST NEIGHBORS"),
                node("p",unusual.row.channel_name+" has the most isolated video. Its "+unusual.feature+
                    " are "+unusual.direction+" the selection’s geometric average."), action);
        } else insight.append(node("p", rows.length<10 ? "Select at least 10 videos for pattern detection." : "No distinct outlier in this selection."));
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
    metric.onchange = () => {focus=null; render();};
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

if (typeof module !== "undefined") module.exports = {prepare,frequencies,related,anomaly,csvCell};
else dashboard();
