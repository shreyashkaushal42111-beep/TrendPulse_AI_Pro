"use strict";

const ViewerRankings=(()=>{
    const csv=typeof module!=="undefined"?require("./creator-data.js"):CreatorData;
    const links=typeof module!=="undefined"?require("./video-links.js"):VideoLinks;
    const clean=s=>s.trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");
    function parse(text,countries) {
        const [columns,...lines]=csv.parseRows(text);
        if (!columns || !lines.length) throw new Error("Choose a CSV with a header and at least one upload.");
        const header=columns.map(clean);
        const col=(...names)=>header.findIndex(h=>names.includes(h));
        const geo=col("country","geography","viewer country","country code","viewer country code");
        const format=col("content type","creator content type","creatorcontenttype","format","video type","content format");
        const title=col("video title","title","content title");
        const id=col("video id","content","video","video url","videoid");
        const views=col("views","video views","view count");
        if (views<0 || (id<0 && title<0)) {
            throw new Error("Export the Content table with Views and either Video title or Video ID.");
        }
        const codes=new Map([["uk","GB"],["usa","US"],["uae","AE"]]);
        for (const [code,name] of countries) {
            codes.set(clean(code),code);
            codes.set(clean(name),code);
        }
        const rows=[];
        let skipped=0;
        for (const line of lines) {
            if (line.length!==columns.length) throw new Error("Some rows have the wrong number of columns. Check the CSV.");
            if (/^(total|grand total|all)$/i.test(line[id] || line[title] || "") ||
                (geo>=0 && /^(total|grand total|all|worldwide|global)$/i.test(line[geo]))) continue;
            const country=geo<0?null:codes.get(clean(line[geo]));
            const video_id=links.videoId(line[id]);
            const name=line[title] || video_id;
            const count=line[views];
            const kind=format<0?null:clean(line[format])==="video on demand"?"Videos":csv.contentType(line[format]);
            // A blank, withheld or rounded count must never turn into zero views.
            if (!name || (geo>=0 && !country) || (format>=0 && !["Videos","Shorts"].includes(kind)) ||
                !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(count)) {skipped++;continue;}
            const value=Number(count.replace(/,/g,""));
            if (!Number.isSafeInteger(value)) throw new Error("A view count is out of range.");
            rows.push({country,kind,video_id,title:name,views:value});
        }
        if (!rows.length) throw new Error("No usable video rows. Check the country, content type and exact view counts.");
        return {rows,skipped,needsCountry:geo<0,needsFormat:format<0};
    }

    function build(report,confirmedCountry,confirmedFormat) {
        if (report.needsCountry && !/^[A-Z]{2}$/.test(confirmedCountry||"")) {
            throw new Error("Confirm the viewer country filter used in Studio first.");
        }
        if (report.needsFormat && !["Videos","Shorts","All"].includes(confirmedFormat)) {
            throw new Error("Select the content filter you used in Studio.");
        }
        const results=new Map();
        let total=0;
        for (const row of report.rows) {
            const country=row.country||confirmedCountry, kind=row.kind||confirmedFormat;
            if (!results.has(country)) results.set(country,new Map());
            const entries=results.get(country);
            const key=row.video_id || "title:"+row.title;
            const old=entries.get(key);
            if (old && (!row.video_id || old.kind!==kind)) {
                throw new Error("Ambiguous uploads. Export unique video IDs with a consistent content type.");
            }
            total+=row.views;
            if (!Number.isSafeInteger(total)) throw new Error("The total view count is out of range.");
            if (old) old.views+=row.views;
            else entries.set(key,{...row,kind,country});
        }
        return results;
    }

    function ranked(results,country,kind) {
        const rows=Array.from(results.get(country)?.values()||[]).filter(r=>r.kind===kind);
        rows.sort((a,b)=>b.views-a.views || a.title.localeCompare(b.title));
        let rank=0;
        return rows.map((row,i)=>{
            if (!i || rows[i-1].views!==row.views) rank=i+1;
            return {...row,rank};
        });
    }
    function renderRows(list,rows,pageSize) {
        list.replaceChildren();
        for (const row of rows.slice(0,pageSize)) {
            const li=document.createElement("li"), rank=document.createElement("b");
            const body=document.createElement("div"), bar=document.createElement("i"), views=document.createElement("strong");
            rank.textContent="#"+row.rank;
            body.textContent=row.title;
            body.dir="auto";
            bar.style.width=(rows[0].views?row.views/rows[0].views*100:0)+"%";
            body.append(bar);
            views.textContent=row.views.toLocaleString("en-US");
            li.append(rank,body,views);
            VideoLinks.append(li,row,true);
            list.append(li);
        }
    }
    return {parse,build,ranked,renderRows};
})();
if (typeof module!=="undefined") module.exports=ViewerRankings;
else if (document.getElementById("viewer-file")) mountViewerRankings();

function mountViewerRankings() {
    const get=id=>document.getElementById(id);
    const root=get("pulse"), market=get("market"), panel=get("viewer-import");
    const file=get("viewer-file"), confirm=get("viewer-confirm"), output=get("viewer-results");
    const geo=get("viewer-geo"), type=get("viewer-type"), error=get("viewer-error");
    const title=root.querySelector("h1"), publicTitle=title.textContent;
    const countries=new Map(Array.from(market.options,o=>[o.value,o.textContent]).filter(([k])=>k.length===2));
    const name=()=>countries.get(market.value);
    const fmt=n=>n.toLocaleString("en-US");
    let report, results, revision=0, pageSize=10;
    let kind=root.dataset.feed==="shorts"?"Shorts":"Videos";
    function clear() {
        report=results=null;
        geo.checked=false;
        type.value="";
        output.hidden=confirm.hidden=error.hidden=true;
        get("viewer-file-name").textContent="";
        get("viewer-list").replaceChildren();
        get("viewer-total").textContent="";
        get("viewer-tabs").replaceChildren();
        pageSize=10;
    }
    function render() {
        const list=get("viewer-list"), tabs=get("viewer-tabs");
        list.replaceChildren();
        tabs.replaceChildren();
        const rows=ViewerRankings.ranked(results,market.value,kind);
        const total=rows.reduce((sum,row)=>sum+row.views,0);
        output.hidden=false;
        if (kind!=="All") {
            for (const value of ["Videos","Shorts"]) {
                const button=document.createElement("button");
                button.type="button";
                button.textContent=value;
                button.setAttribute("aria-pressed",String(value===kind));
                button.onclick=()=>{kind=value;pageSize=10;render();tabs.querySelector('[aria-pressed="true"]').focus();};
                tabs.append(button);
            }
        }
        const label=(kind==="All"?"upload":kind==="Videos"?"video":"Short")+(rows.length===1?"":"s");
        get("viewer-total").textContent=(rows.length?
            fmt(total)+" views from "+name()+" · "+fmt(rows.length)+" "+label+" in this export":
            "No "+label+" with reported views from "+name()+" in this export.")+
            (report.skipped?" · "+fmt(report.skipped)+" unusable rows skipped":"");
        ViewerRankings.renderRows(list,rows,pageSize);
        get("viewer-more").hidden=rows.length<=pageSize;
    }
    function updateCountry() {
        title.textContent="Views from "+name();
        if (results) render();
        else {
            geo.checked=false;
            get("viewer-geo-field").querySelector("span").textContent="I filtered Geography to "+name()+" only in Studio.";
        }
    }
    function fail(e) {
        error.textContent=e.message;
        error.hidden=false;
    }
    function apply() {
        error.hidden=true;
        try {
            results=ViewerRankings.build(report,geo.checked?market.value:"",type.value);
            const formats=new Set(Array.from(results.get(market.value)?.values()||[],r=>r.kind));
            kind=report.needsFormat?type.value:formats.has(kind)?kind:formats.has("Shorts")?"Shorts":"Videos";
            confirm.hidden=true;
            render();
        } catch(e) {fail(e);}
    }
    get("viewer-open").onclick=()=>{
        root.classList.add("viewer-active");
        panel.hidden=false;
        get("viewer-open").setAttribute("aria-expanded","true");
        updateCountry();
        file.focus();
    };
    get("viewer-close").onclick=()=>{
        revision++;
        clear();
        file.value="";
        if (market.value!==root.dataset.market) {
            location.assign("/?market="+encodeURIComponent(market.value)+(kind==="Shorts"?"&feed=shorts":""));
            return;
        }
        panel.hidden=true;
        title.textContent=publicTitle;
        root.classList.remove("viewer-active");
        get("viewer-open").setAttribute("aria-expanded","false");
        get("viewer-open").focus();
    };
    market.addEventListener("change",()=>{
        if (!panel.hidden && countries.has(market.value)) updateCountry();
    });
    file.onchange=async()=>{
        const chosen=file.files[0];
        if (!chosen) return;
        const ticket=++revision;
        clear();
        file.value="";
        get("viewer-file-name").textContent=chosen.name;
        try {
            if (chosen.size>8*1024*1024) throw new Error("Choose a CSV smaller than 8 MB.");
            const text=await chosen.text();
            if (ticket!==revision) return;
            report=ViewerRankings.parse(text,countries);
            get("viewer-geo-field").hidden=!report.needsCountry;
            get("viewer-type-field").hidden=!report.needsFormat;
            if (report.needsCountry || report.needsFormat) confirm.hidden=false;
            else apply();
        } catch(e) {if (ticket===revision) fail(e);}
    };
    get("viewer-apply").onclick=apply;
    get("viewer-more").onclick=()=>{pageSize+=20;render();};
}
