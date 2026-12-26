"use strict";

const EarningsUI=(()=>{
    const get=id=>document.getElementById("er-"+id);
    const node=(tag,text="")=>{
        const el=document.createElement(tag);
        el.textContent=text;
        return el;
    };
    const count=n=>Number.isFinite(n)?n.toLocaleString("en-US"):"—";
    const read=(el,integer=false)=>el.validity.valid?Earnings.input(el.value,integer):null;
    const rates=()=>({Videos:read(get("rate-v")),Shorts:read(get("rate-s")),spread:Number(get("spread").value)});
    const currency=()=>get("currency").value;
    const range=result=>Earnings.range(result,currency());
    const pageSize=8;
    let data,summary,selectRow,page=0;
    const entries=get("entries");
    function add(format) {
        const entry=node("div"),shorts=format==="Shorts";
        entry.className="er-entry";
        entry.dataset.format=format;
        const label=shorts?"Short":"Video";
        function field(name,type) {
            const wrapper=node("label",name),input=node("input");
            input.type=type;
            if (type==="number") {
                input.min="0";
                input.max=String(Number.MAX_SAFE_INTEGER);
                input.inputMode="numeric";
            } else {
                input.maxLength=200;
                input.placeholder="Title or total";
            }
            wrapper.append(input);
            entry.append(wrapper);
        }
        field(label,"text");
        field("Views","number");
        if (shorts) field("Engaged views","number");
        const remove=node("button","Remove");
        remove.type="button";
        remove.className="cr-link";
        remove.setAttribute("aria-label","Remove "+label.toLowerCase()+" row");
        remove.onclick=()=>{entry.remove();preview();};
        entry.append(remove);
        entries.append(entry);
        return entry;
    }
    function manual() {
        const rows=[];
        const rates={Videos:read(get("video")),Shorts:read(get("short")),spread:Number(get("width").value)};
        for (const entry of entries.children) {
            const [title,views,engaged]=entry.querySelectorAll("input");
            if (![title,views,engaged].some(el=>el?.value.trim())) continue;
            const format=entry.dataset.format;
            const row={format,title:title.value.trim()||format+" · "+(rows.length+1),
                views:read(views,true),engaged:engaged?read(engaged,true):null,history:[],date:""};
            if (row.views===null) return {error:"Enter views for each row you use."};
            if (engaged && row.engaged===null) return {error:"Add engaged views for each Short."};
            if (engaged && row.engaged>row.views) return {error:"Engaged views cannot exceed total views for the same period."};
            if (rates[format]===null) return {error:"Enter the "+(engaged?"Shorts":"video")+" RPM for your period."};
            rows.push(row);
        }
        return {rows,rates,name:get("name").value.trim()||"My earnings estimate",currency:get("unit").value,manual:true};
    }
    function preview() {
        const source=manual();
        get("error").textContent="";
        get("preview").textContent=source.error?source.error:source.rows.length?
            "Estimated total · "+Earnings.range(Earnings.report(source,source.rows,source.rates),source.currency):"";
    }
    function setup(open) {
        for (const [id,format] of [["add-video","Videos"],["add-short","Shorts"]]) {
            get(id).onclick=()=>add(format).querySelector("input").focus();
            add(format);
        }
        const calc=document.getElementById("cr-calc");
        calc.oninput=preview;
        calc.onsubmit=e=>{
            e.preventDefault();
            const source=manual();
            if (source.error || !source.rows.length) {
                get("error").textContent=source.error||"Enter figures for a video or Short to continue.";
                return;
            }
            open(source);
            get("panel").scrollIntoView({block:"nearest"});
        };
    }
    function start(source,refresh,onFormat,onSelect) {
        data=source;
        summary=null;
        page=0;
        selectRow=onSelect;
        get("panel").hidden=true;
        get("rows").replaceChildren();
        if (!data.studio && !data.manual) return;
        const unknown=data.rows.filter(row=>row.format==="Unknown");
        get("fallback").hidden=!unknown.length;
        get("default").value="";
        get("default").onchange=()=>{
            for (const row of unknown) row.format=get("default").value||"Unknown";
            onFormat();
        };
        get("details").open=!!source.manual || source.rows.length<=8 || source.rows.some(r=>Number.isFinite(r.revenue)||Number.isFinite(r.rpm));
        get("rate-v").value=data.rates?.Videos??"";
        get("rate-s").value=data.rates?.Shorts??"";
        const spread=get("spread"),width=String(data.rates?.spread??data.spread??25);
        if (![...spread.options].some(o=>o.value===width)) spread.add(new Option("±"+width+"%",width));
        spread.value=width;
        const unit=get("currency");
        if (data.currency && ![...unit.options].some(o=>o.value===data.currency)) unit.add(new Option(data.currency,data.currency));
        unit.disabled=!!data.currency;
        unit.value=data.currency||(!data.rows.some(r=>Number.isFinite(r.revenue)||Number.isFinite(r.rpm))?"INR":"");
        spread.onchange=unit.onchange=get("rate-v").oninput=get("rate-s").oninput=refresh;
    }
    function render(rows) {
        summary=Earnings.report(data,rows,rates());
        get("panel").hidden=!summary || !rows.length;
        if (get("panel").hidden) return null;
        const {items,groups,amount,missing,reported,count:covered}=summary;
        const estimated=covered-reported;
        get("coverage").textContent=[reported+" from Studio",estimated+" estimated",missing+" missing"].join("  ·  ");
        const cards=get("cards");
        cards.replaceChildren();
        function card(name,result,note,format) {
            const value=result.amount;
            const el=node(format?"button":"div");
            el.append(node("small",name),node("strong",range(result)),node("small",note));
            if (format) {
                el.type="button";
                el.title="Filter by "+format;
                el.onclick=()=>{
                    const select=document.getElementById("cr-format");
                    select.value=select.value===format?"":format;
                    select.onchange();
                };
                el.setAttribute("aria-pressed",String(document.getElementById("cr-format").value===format));
                if (value>=0 && value!==null && amount>0 && groups.every(g=>g.amount===null || g.amount>=0)) {
                    const bar=node("span");
                    bar.className="er-share";
                    bar.style.setProperty("--share",100*value/amount+"%");
                    const share=(100*value/amount).toFixed(1)+"% of covered earnings";
                    bar.title=share;
                    el.setAttribute("aria-label",name+" · "+range(result)+" · "+share+" · "+note);
                    el.append(bar);
                }
            }
            cards.append(el);
        }
        card((missing?"Partial ":"")+(estimated?"estimated total":"selected total")+(currency()?" · "+currency():""),
            summary,covered+" of "+items.length+" rows covered");
        for (const group of groups) {
            let detail=count(group.views.amount)+" views";
            if (group.format==="Shorts") {
                detail+=" · "+count(group.engaged.amount)+" engaged";
                if (group.engaged.missing) detail+=" ("+group.engaged.count+"/"+group.size+")";
            }
            card(group.format+" · "+group.size,group,detail,group.format);
        }
        const notes=[data.manual?"Estimate from your own inputs.":"Only selected rows in the export period are included."];
        if (estimated) notes.push(summary.spread?"Illustrative range at ±"+summary.spread+"% of base RPM.":"Using fixed RPM.");
        if (groups.length>1 && amount>0 && groups.every(g=>g.amount===null || g.amount>=0))
            notes.push("Bars show shares at the base RPM.");
        if (missing) notes.push([...new Set(items.filter(i=>i.amount===null).map(i=>i.source))].join(" · ")+".");
        if (!currency()) notes.push("Select the currency used in your file.");
        if (get("default").value) notes.push("Unlabelled rows treated as "+get("default").value+".");
        get("note").textContent=notes.join(" ");
        page=0;
        items.sort((a,b)=>(b.amount??-Infinity)-(a.amount??-Infinity));
        get("summary").textContent=(data.daily?"Daily earnings":"Earnings by upload")+" · "+count(items.length);
        drawRows();
        return summary;
    }
    function drawRows() {
        const {items}=summary;
        const body=get("rows");
        body.replaceChildren();
        for (const item of items.slice(page*pageSize,(page+1)*pageSize)) {
            const {row,source,rpm}=item;
            const tr=node("tr"),cell=node("td"),title=node("button",row.title);
            title.type="button";
            title.className="cr-link";
            title.onclick=()=>selectRow(row);
            cell.append(title);
            const basis=Number.isFinite(rpm)?source+" · "+rpm:source;
            tr.append(cell,...[row.format,count(row.views),count(row.engaged),range(item),basis].map(v=>node("td",v)));
            body.append(tr);
        }
        const pages=Math.ceil(items.length/pageSize);
        get("pages").hidden=pages<=1;
        get("page").textContent=(page+1)+" / "+pages;
        get("prev").disabled=page===0;
        get("next").disabled=page+1>=pages;
    }
    get("prev").onclick=()=>{page--;drawRows();};
    get("next").onclick=()=>{page++;drawRows();};
    return {setup,start,render,currency,rates};
})();
