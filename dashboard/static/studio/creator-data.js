"use strict";

// All parsing, charts and comparisons use the same normalized rows.
const CreatorData = (() => {
    const links=typeof module!=="undefined"?require("./video-links.js"):VideoLinks;
    const labels = {
        views: "Views", likes: "Likes", comments: "Comments", rate: "Interaction rate",
        hours: "Watch hours", subscribers: "Subscribers", impressions: "Impressions",
        engaged: "Engaged views"
    };
    const aliases = {
        title: ["video title", "title", "video name", "video", "content title"],
        date: ["video publish time", "video publish date", "published at", "publish date",
            "upload date", "date", "day", "published", "video published at"],
        views: ["views", "view count", "video views", "total views"],
        likes: ["likes", "like count", "total likes"],
        comments: ["comments", "comments added", "comment count", "comments count", "total comments"],
        hours: ["watch time (hours)", "watch hours", "watch time hours"],
        subscribers: ["subscribers", "subscribers gained", "net subscribers"],
        impressions: ["impressions"], engaged: ["engaged views", "engaged view count"],
        format: ["content type", "video type", "content format", "format"]
    };
    const valid = Number.isFinite;
    const parseError = "Check the CSV quotes and column separators. Use an English YouTube Studio table export.";
    function parseRows(text) {
        text = text.replace(/^\uFEFF/, "").trim();
        const head = text.split(/\r?\n/,1)[0];
        const sep = [",",";","\t"].sort((a,b) => head.split(b).length-head.split(a).length)[0];
        const rows = [];
        let row = [], field = "", quoted = false;
        for (let i=0; i<=text.length; i++) {
            const c = text[i];
            if (quoted) {
                if (c === '"') {
                    if (text[i+1] === '"') {field += '"'; i++;}
                    else quoted = false;
                } else field += c;
            } else if (c === '"' && !field) {
                quoted = true;
            } else if (c === sep || c === "\n" || c === "\r" || c === undefined) {
                row.push(field.trim());
                field = "";
                if (row.length > 256) throw new Error("Choose a CSV with at most 256 columns.");
                if (c !== sep) {
                    if (row.some(Boolean)) rows.push(row);
                    row = [];
                    if (c === "\r" && text[i+1] === "\n") i++;
                    if (rows.length > 20002) throw new Error("Choose a smaller export with up to 20,000 rows.");
                }
            } else field += c;
        }
        if (quoted) throw new Error(parseError);
        return rows;
    }

    function number(value, key) {
        if (!value || /^(?:-|—|n\/a|null)$/i.test(value)) return null;
        const clean = value.trim().toLowerCase();
        if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?[kmb]?$/.test(clean))
            return null;
        const scale = {k:1000,m:1000000,b:1000000000}[clean.at(-1)] || 1;
        const n = Number(clean.replace(/,|[kmb]$/g,"")) * scale;
        if (Math.abs(n)>Number.MAX_SAFE_INTEGER || (n<0 && !["subscribers","revenue"].includes(key))) return null;
        return ["hours","revenue","rpm"].includes(key) || Number.isInteger(n) ? n : null;
    }

    // The public video endpoint does not supply a Shorts flag. A tag search
    // is literal and never determines a video's format or revenue basis.
    const tagged=row=>/(?:^|[^\p{L}\p{M}\p{N}_])#shorts(?![\p{L}\p{M}\p{N}_])/iu.test(row.title);
    const matchesFormat=(row,filter)=>!filter || (filter==="tag" ? tagged(row) : row.format===filter);
    function formatOptions(rows,privateData) {
        const tags=rows.filter(tagged).length;
        const options=[["",privateData?"All formats":"All uploads"]];
        if (privateData) {
            for (const format of ["Shorts","Videos","Live","Other","Unknown"]) {
                const count=rows.filter(r=>r.format===format).length;
                if (count) options.push([format,format+" · "+count]);
            }
        }
        if (tags) options.push(["tag","#Shorts in title · "+tags]);
        return options.map(([value,label])=>new Option(label,value));
    }
    function contentType(value) {
        const type=(value||"").toLowerCase().trim().replace(/[-_]+/g," ");
        if (/^(?:youtube )?shorts?$/.test(type)) return "Shorts";
        if (/^(?:(?:youtube|regular|long form) )?videos?$|^long form$/.test(type)) return "Videos";
        if (/^live(?: streams?|streams?)?$/.test(type)) return "Live";
        return type && type!=="unknown" ? "Other" : "Unknown";
    }

    function moneyColumns(header,lines) {
        const columns={}, codes=new Set();
        const symbols={"₹":"INR","$":"USD","£":"GBP","€":"EUR"};
        const record=token=>{
            if (!token) return;
            const code=symbols[token]||token.toUpperCase();
            if (!/^[A-Z]{3}$/.test(code)) throw new Error("Use a currency code like INR or USD for revenue and RPM.");
            codes.add(code);
        };
        header.forEach((name,i)=>{
            const match=name.match(/^(?:(?:your )?(?:estimated )?revenue|rpm|revenue per (?:1,?000|mille)(?: views)?)(?:\s*(?:\(([^)]+)\)|\[([^\]]+)\]|([a-z]{3})))?$/);
            if (!match) return;
            const key=/^(rpm|revenue per)/.test(name)?"rpm":"revenue";
            if (key in columns) throw new Error("Keep one "+key+" column per file.");
            columns[key]=i;
            record(match[1]||match[2]||match[3]);
            for (const line of lines) {
                const cell=line[i]||"";
                const token=cell.match(/^(?:[a-z]{3}|[₹$£€])(?=\s*[-\d])/i)?.[0];
                if (token==="$" && codes.size===1 && ["CAD","AUD","NZD","SGD","HKD"].includes([...codes][0])) continue;
                record(token);
            }
        });
        const currencyIndex=header.indexOf("currency");
        if (currencyIndex>=0 && Object.keys(columns).length)
            for (const line of lines) record(line[currencyIndex]);
        if (codes.size>1) throw new Error("Revenue and RPM must use one currency per file. No exchange rates are applied.");
        return {columns,currency:[...codes][0]||""};
    }

    function dateKey(value) {
        if (!value) return "";
        const iso = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/);
        if (iso) {
            const key = [iso[1],iso[2].padStart(2,"0"),iso[3].padStart(2,"0")].join("-");
            const d = new Date(key+"T00:00:00Z");
            return valid(+d) && d.toISOString().startsWith(key) ? key : "";
        }
        // Ambiguous numeric dates are left undated. Studio also exports e.g. Sep 12, 2026.
        if (!/^(?:[a-z]{3,9} \d{1,2},? \d{4}|\d{1,2} [a-z]{3,9} \d{4})$/i.test(value)) return "";
        const stamp = Date.parse(value+" UTC");
        return valid(stamp) ? new Date(stamp).toISOString().slice(0,10) : "";
    }

    function importCSV(text) {
        const [raw,...lines] = parseRows(text);
        if (!raw || !lines.length) throw new Error("Include a header and at least one data row.");
        const header = raw.map(cell => cell.toLowerCase().replace(/[_\s]+/g," ").trim());
        const keys = {};
        for (const [key,list] of Object.entries(aliases)) {
            const name = list.find(n=>header.includes(n));
            keys[key] = header.indexOf(name);
            if (name && keys[key] !== header.lastIndexOf(name))
                throw new Error("Duplicate header: "+name+". Keep one column per metric.");
        }
        const daily = keys.title < 0;
        if (keys.views<0 || (daily && keys.date<0))
            throw new Error("Include Views and either Video title or Date. Use the English Table data or Totals export.");
        const id = header.indexOf("content");
        const references=["video id","youtube video id","content","video url","youtube url",
            "video link","youtube link","url","link"].map(name=>header.indexOf(name)).filter(i=>i>=0);
        const {columns,currency}=moneyColumns(header,lines);
        const variation=header.indexOf("rpm variation (%)");
        const widths=new Set();
        const rows = [];
        let skipped = 0, totals = 0;
        for (const line of lines) {
            if (line.length !== header.length) throw new Error(parseError);
            const title = line[keys.title] || "";
            const rawDate = line[keys.date];
            if (/^(grand )?total(s)?$/i.test(line[id] || title || rawDate || "")) {
                totals++;
                continue;
            }
            const date = dateKey(rawDate);
            const entry = {title:daily ? date : title,date,history:[]};
            if (!daily) {
                const ids=new Set(references.map(i=>links.videoId(line[i])).filter(Boolean));
                if (ids.size===1) entry.video_id=ids.values().next().value;
            }
            entry.format=contentType(line[keys.format]);
            for (const [key,i] of Object.entries(columns)) {
                entry[key]=number(line[i].replace(/^(?:[a-z]{3}|[₹$£€])\s*/i,""),key);
            }
            for (const key of Object.keys(labels)) {
                if (key!=="rate") entry[key]=number(line[keys[key]],key);
            }
            if (!entry.title || !valid(entry.views)) {skipped++; continue;}
            if (variation>=0 && line[variation]) widths.add(number(line[variation],"rpm"));
            rows.push(entry);
        }
        if (!rows.length) throw new Error("No usable rows. Check video titles, numeric Views and dates such as 2026-12-01.");
        if (rows.length>20000) throw new Error("Choose up to 20,000 data rows.");
        if (daily && new Set(rows.map(r=>r.date)).size!==rows.length)
            throw new Error("There are repeated dates. Use the daily Totals file or a table with Video title.");
        const [spread]=widths;
        if (widths.size && (widths.size>1 || !valid(spread) || spread>100))
            throw new Error("Use one RPM variation between 0 and 100 for the entire file.");
        return {rows, daily, skipped, totals, currency, studio:true, spread};
    }

    function rate(row) {
        if (!(row.views>0) || !valid(row.likes) || !valid(row.comments)) return null;
        return 100*(row.likes+row.comments)/row.views;
    }
    function value(row,key) {
        return key==="rate" ? rate(row) : row[key];
    }
    function summary(rows,key) {
        const subset = rows.filter(r=>valid(value(r,key)));
        const count = subset.length;
        if (!count) return {amount:null,count};
        const sum = k => subset.reduce((s,r)=>s+r[k],0);
        const amount = key==="rate" ? 100*(sum("likes")+sum("comments"))/sum("views") : sum(key);
        return {amount,count};
    }
    function ranking(rows,key) {
        return rows.filter(r=>valid(value(r,key))).sort((a,b)=>value(b,key)-value(a,key));
    }
    function selectRows(rows, query, days) {
        const q = query.trim().toLowerCase();
        const latest = rows.reduce((latest,r)=>r.date>latest ? r.date : latest,"");
        const start = days && latest ? Date.parse(latest)-(days-1)*86400000 : null;
        return rows.filter(r=>r.title.toLowerCase().includes(q) &&
            (start===null || (r.date && Date.parse(r.date)>=start)));
    }
    // Peer baseline from the five closest view counts. Exclude the target,
    // require similar reach and use the median so a single large reaction cannot dominate.
    function peers(rows,target) {
        if (!valid(rate(target)) || target.views<100) return null;
        const neighbors = rows.filter(r=>r!==target && valid(rate(r)) && r.views>=100 &&
            r.views>=target.views/2 && r.views<=target.views*2)
            .sort((a,b)=>Math.abs(Math.log(a.views/target.views))-Math.abs(Math.log(b.views/target.views))).slice(0,5);
        if (neighbors.length<3) return null;
        const values = neighbors.map(rate).sort((a,b)=>a-b);
        const mid = Math.floor(values.length/2);
        const median = (values[mid]+values[values.length-1-mid])/2;
        return {median, count:values.length, gap:rate(target)-median};
    }

    // Compare repeated title terms with the other uploads. A one-off success
    // cannot form a group, and repeated words in one title count only once.
    function titleSignal(rows) {
        const eligible = rows.filter(r=>valid(rate(r)) && r.views>=100);
        if (eligible.length < 6) return null;
        const ignored = new Set("and the how this from with for your all today part full live video videos new official shorts you episode sample".split(" "));
        const groups = new Map();
        let total=0;
        for (const row of eligible) {
            const tokens = row.title.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
            const engagement=rate(row);
            total+=engagement;
            for (const word of new Set(tokens)) {
                if (word.length<3 || ignored.has(word) || /^\d+$/.test(word)) continue;
                const group=groups.get(word) || {sum:0,count:0};
                group.count++;
                group.sum+=engagement;
                groups.set(word,group);
            }
        }
        let best=null;
        for (const [term,{sum,count}] of groups) {
            const rest=eligible.length-count;
            if (count<3 || rest<3) continue;
            const avg=sum/count, other=(total-sum)/rest;
            // Shrink differences for smaller groups when ordering candidates.
            const score=(avg-other)/(1+3/count+3/rest);
            if (score>0.01 && (!best || score>best.score)) best={term,count,rest,avg,other,score};
        }
        return best;
    }
    function csv(rows,keys,daily=false,extra=[]) {
        if (!daily && rows.some(row=>links.watch(row))) extra=[...extra,{name:"YouTube URL",read:links.watch}];
        const field = v => {
            if (valid(v)) return String(+v.toFixed(10));
            const s = String(v??"");
            return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : "") + s.replaceAll('"','""') + '"';
        };
        const head = [...(daily?[]:["Video title"]),"Date",...keys.map(k=>labels[k]),...extra.map(c=>c.name)];
        return "\uFEFF"+[head.join(","),...rows.map(r=>[...(daily?[]:[r.title]),r.date,...keys.map(k=>value(r,k)),...extra.map(c=>c.read(r))].map(field).join(","))].join("\r\n");
    }
    return {labels,importCSV,parseRows,contentType,dateKey,rate,value,summary,ranking,selectRows,peers,titleSignal,csv,tagged,matchesFormat,formatOptions};
})();
if (typeof module !== "undefined") module.exports=CreatorData;
