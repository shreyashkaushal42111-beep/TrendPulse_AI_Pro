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
                input.placeholder="Title or total (optional)";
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
    const calc=document.getElementById("cr-calc");
    let submitted=false;
    const entered=field=>!!field.value.trim() || field.validity.badInput;

    function manual() {
        const rows=[], errors=new Map(), used=new Set();
        const firstByFormat=new Map();
        const rates={spread:Number(get("width").value)};
        function number(field,label,required,integer=false) {
            FieldErrors.markRequired(field,required);
            const value=read(field,integer);
            if (value===null && entered(field))
                errors.set(field,integer?"Enter a whole number of 0 or more.":"Enter a valid RPM of 0 or more.");
            else if (value===null && required) errors.set(field,"Enter "+label+".");
            return value;
        }
        for (const entry of entries.children) {
            const [title,views,engaged]=entry.querySelectorAll("input");
            const needed=[title,views,engaged].some(el=>el && entered(el));
            const format=entry.dataset.format;
            if (!firstByFormat.has(format)) firstByFormat.set(format,{views,engaged});
            const total=number(views,"views",needed,true);
            const active=engaged?number(engaged,"engaged views",needed,true):null;
            if (!needed) continue;
            if (active!==null && total!==null && active>total)
                errors.set(engaged,"Engaged views cannot exceed total views.");
            used.add(format);
            rows.push({format,title:title.value.trim()||format+" · "+(rows.length+1),
                views:total,engaged:active,history:[],date:""});
        }
        for (const [format,id,label] of [["Videos","video","video RPM"],["Shorts","short","Shorts RPM"]]) {
            rates[format]=number(get(id),label,used.has(format));
        }
        if (!rows.length && firstByFormat.size) {
            // Show what each alternative needs before entry, without requiring
            // both formats. Once a rate is entered, guide that format first.
            const choices=[...firstByFormat.keys()];
            const rateFor=format=>get(format==="Videos"?"video":"short");
            const chosen=choices.find(format=>entered(rateFor(format)));
            for (const format of chosen?[chosen]:choices) {
                const {views,engaged}=firstByFormat.get(format);
                FieldErrors.markRequired(rateFor(format),false,true);
                FieldErrors.markRequired(views,!!chosen,true);
                if (engaged) FieldErrors.markRequired(engaged,!!chosen,true);
            }
            const {views,engaged}=firstByFormat.get(chosen||choices[0]);
            errors.set(views,"Enter views for a video or a Short.");
            if (chosen && engaged) errors.set(engaged,"Enter engaged views.");
        }
        const source={rows,rates,name:get("name").value.trim()||"My earnings estimate",currency:get("unit").value,manual:true};
        return {source,errors};
    }
    function preview(focus=false) {
        const {source,errors}=manual();
        const valid=source.rows.length && !errors.size;
        get("preview").textContent=valid?
            "Estimated total · "+Earnings.range(Earnings.report(source,source.rows,source.rates),source.currency):"";
        get("error").textContent=submitted && !entries.children.length?"Add a video or Short to continue.":"";
        if (submitted) FieldErrors.show(calc,errors,focus);
        else for (const field of calc.querySelectorAll('[aria-invalid="true"]')) FieldErrors.set(field,errors.get(field));
        if (focus && !entries.children.length && !errors.size) get("add-video").focus();
        return valid?source:null;
    }
    function setup(open) {
        for (const [id,format] of [["add-video","Videos"],["add-short","Shorts"]]) {
            get(id).onclick=()=>{
                const entry=add(format);
                preview();
                entry.querySelector("input").focus();
            };
            add(format);
        }
        preview();
        calc.noValidate=true;
        calc.oninput=()=>preview();
        calc.addEventListener("focusout",event=>{
            if (!submitted && event.target.type==="number" && event.relatedTarget?.matches("input,select"))
                FieldErrors.set(event.target,manual().errors.get(event.target));
        });
        calc.onsubmit=e=>{
            e.preventDefault();
            submitted=true;
            const source=preview(true);
            if (!source) return;
            submitted=false;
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
        // Studio reports work without an estimate. Manual amounts need the rate for each visible format.
        for (const [format,id,label] of [["Videos","rate-v","video"],["Shorts","rate-s","Shorts"]]) {
            const field=get(id);
            const required=data.manual && items.some(item=>item.row.format===format);
            FieldErrors.markRequired(field,!!required);
            FieldErrors.set(field,read(field)!==null?"":entered(field)?"Enter a valid RPM of 0 or more.":
                required?"Enter "+label+" RPM.":"");
        }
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
            VideoLinks.append(cell,row,true);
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
