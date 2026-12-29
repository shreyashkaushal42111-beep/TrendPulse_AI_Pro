"use strict";

(()=>{
    const get=id=>document.getElementById(id), board=get("mine-board");
    const selector=get("my-country"), days=get("mine-days"), status=get("mine-status");
    const list=get("viewer-list"), countries=get("mine-countries");
    const buttons=[...document.querySelectorAll("#mine-report [data-kind]")];
    const number=n=>n.toLocaleString("en-US");
    let report, results, kind="Videos", limit=10, pending;
    function choose(code) {
        selector.value=code;
        selector.dispatchEvent(new Event("country-sync"));
    }
    function render() {
        for (const b of buttons) b.setAttribute("aria-pressed",String(b.dataset.kind===kind));
        const name=selector.selectedOptions[0].textContent;
        const current=report.countries.find(row=>row.code===report.country);
        const rows=ViewerRankings.ranked(results,report.country,kind);
        get("mine-heading").textContent=kind+" · "+name;
        const total=current && current[kind];
        const label=kind==="Videos"?"videos":"Shorts";
        get("mine-total").textContent=(Number.isSafeInteger(total)?number(total)+" views from "+name+" · ":"")+
            (rows.length?number(rows.length)+" ranked":"No "+label+" with reported views from "+name+" in this period.");
        ViewerRankings.renderRows(list,rows,limit);
        get("mine-more").hidden=rows.length<=limit;
        countries.replaceChildren();
        const locations=report.countries.filter(c=>c[kind]>0).sort((a,b)=>b[kind]-a[kind]).slice(0,8);
        if (!locations.length) countries.textContent="No viewer locations reported for this format.";
        for (const row of locations) {
            const b=document.createElement("button"), label=document.createElement("span"), count=document.createElement("strong");
            b.type="button";
            label.textContent=row.name;
            count.textContent=number(row[kind]);
            b.setAttribute("aria-pressed",String(row.code===report.country));
            b.append(label,count);
            b.onclick=()=>{choose(row.code);load();};
            countries.append(b);
        }
        get("mine-limit").textContent=(report.limited?"YouTube returned the top 200 uploads across formats. ":"")+
            (report.unclassified?"Uploads without a confirmed format are excluded. ":"")+
            "YouTube may delay recent data or withhold small audiences. Country totals can exceed the views on listed uploads.";
        board.hidden=false;
    }
    async function load() {
        pending?.abort();
        const controller=pending=new AbortController();
        board.hidden=true;
        status.textContent="Loading YouTube Analytics…";
        status.removeAttribute("class");
        get("mine-report").setAttribute("aria-busy","true");
        const body=new URLSearchParams({country:selector.value,days:days.value});
        try {
            const response=await fetch(get("mine-report").dataset.url,{
                method:"POST",mode:"same-origin",cache:"no-store",signal:controller.signal,body,
                headers:{"X-CSRFToken":document.querySelector("[name=csrfmiddlewaretoken]").value}
            });
            if (!response.headers.get("content-type")?.includes("application/json")) throw new Error();
            const data=await response.json();
            if (pending!==controller) return;
            if (!response.ok) {
                status.className="mine-error";
                status.textContent=data.error||"Unable to read this report. Sign in again.";
                return;
            }
            if (!data.country) {
                report=results=null;
                list.replaceChildren();
                countries.replaceChildren();
                status.textContent="Your channel is connected. YouTube has no country data to rank for this period.";
                return;
            }
            const initial=!report;
            report=data;
            results=ViewerRankings.build(report);
            if (initial && data.rows.length && data.rows.every(row=>row.kind==="Shorts")) kind="Shorts";
            choose(data.country);
            limit=10;
            status.textContent=data.start+" – "+data.end+" · Pacific time · YouTube Analytics";
            render();
        } catch {
            if (pending!==controller) return;
            status.className="mine-error";
            status.textContent="The report could not load. Refresh to try again.";
        } finally {
            if (pending===controller) get("mine-report").setAttribute("aria-busy","false");
        }
    }
    for (const b of buttons) b.onclick=()=>{kind=b.dataset.kind;limit=10;render();};
    get("mine-more").onclick=()=>{limit+=20;render();};
    selector.onchange=days.onchange=get("mine-refresh").onclick=load;
    window.addEventListener("pagehide",()=>{pending?.abort();board.hidden=true;});
    window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
    load();
})();
