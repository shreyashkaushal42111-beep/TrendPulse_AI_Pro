"use strict";

// Revenue is strictly local to Studio exports or independently entered counts.
// An empty field means unavailable. A reported zero is a real observation.
const Earnings=(()=>{
    const valid=Number.isFinite;
    function input(value,integer=false) {
        if (!/^\d+(?:\.\d+)?$|^\.\d+$/.test(value.trim())) return null;
        const n=Number(value);
        return n<=Number.MAX_SAFE_INTEGER && (!integer || Number.isInteger(n)) ? n : null;
    }
    function estimate(count,rpm) {
        if (![count,rpm].every(n=>valid(n) && n>=0)) return null;
        const amount=count*rpm/1000;
        return amount<=Number.MAX_SAFE_INTEGER?amount:null;
    }
    // Only RPM-based estimates vary. A reported amount stays fixed at both ends.
    const variation=n=>valid(n) && n>=0 && n<=100?n:25;
    function item(row,rates) {
        if (valid(row.revenue)) return {amount:row.revenue,low:row.revenue,high:row.revenue,source:"Studio"};
        const shorts=row.format==="Shorts";
        if (!shorts && row.format!=="Videos") return {amount:null,source:row.format==="Unknown"?"Choose format":"No revenue"};
        const basis=shorts?row.engaged:row.views;
        if (!valid(basis)) return {amount:null,source:shorts?"Needs engaged views":"Needs views"};
        const fileRate=valid(row.rpm);
        const rpm=fileRate?row.rpm:rates[row.format];
        if (!valid(rpm)) return {amount:null,source:"Needs RPM"};
        const amount=estimate(basis,rpm);
        const width=variation(rates.spread);
        if (amount===null || amount*(1+width/100)>Number.MAX_SAFE_INTEGER)
            return {amount:null,source:"Check value"};
        return {amount,low:amount*(100-width)/100,high:amount*(100+width)/100,
            source:fileRate?"File RPM":"Your RPM",rpm};
    }
    function total(items) {
        const covered=items.filter(i=>valid(i.amount));
        const sum=key=>covered.length?covered.reduce((s,i)=>s+(i[key]??i.amount),0):null;
        return {amount:sum("amount"),low:sum("low"),high:sum("high"),count:covered.length,missing:items.length-covered.length,
            reported:covered.filter(i=>i.source==="Studio").length};
    }
    function report(source,rows,rates={}) {
        if (!(source.studio || source.manual) || source.publicChannel) return null;
        const spread=variation(rates.spread??source.spread);
        const settings={...rates,spread};
        const items=rows.map(row=>({row,...item(row,settings)}));
        const groups=[];
        for (const format of ["Videos","Shorts","Live","Other","Unknown"]) {
            const subset=items.filter(i=>i.row.format===format);
            if (!subset.length) continue;
            const sum=key=>total(subset.map(i=>({amount:i.row[key]})));
            groups.push({format,views:sum("views"),engaged:sum("engaged"),size:subset.length,...total(subset)});
        }
        return {groups,items,spread,...total(items)};
    }
    function columns(source,currency,rates={}) {
        if (!(source.studio || source.manual) || source.publicChannel) return [];
        const unit=currency?" ("+currency+")":"";
        const settings={...rates,spread:variation(rates.spread??source.spread)};
        const estimates=new WeakMap();
        function get(row) {
            if (!estimates.has(row)) estimates.set(row,item(row,settings));
            return estimates.get(row);
        }
        return [
            {name:"Content type",read:r=>r.format},
            {name:"Estimated revenue"+unit,read:r=>r.revenue},
            {name:"RPM"+unit,read:r=>r.rpm??get(r).rpm},
            {name:"Applied RPM"+unit,read:r=>get(r).rpm},
            {name:"RPM variation (%)",read:()=>settings.spread},
            {name:"TrendPulse low"+unit,read:r=>get(r).low},
            {name:"TrendPulse high"+unit,read:r=>get(r).high},
            {name:"TrendPulse amount"+unit,read:r=>get(r).amount},
            {name:"Amount source",read:r=>get(r).source}
        ];
    }
    function money(amount,currency) {
        if (!valid(amount)) return "—";
        const digits=amount && Math.abs(amount)<0.01?6:2;
        return amount.toLocaleString(currency==="INR"?"en-IN":"en-US",{
            ...(currency?{style:"currency",currency}:{}),minimumFractionDigits:2,maximumFractionDigits:digits
        });
    }
    function range(result,currency) {
        if (!valid(result.amount)) return "—";
        const low=money(result.low??result.amount,currency),high=money(result.high??result.amount,currency);
        return low===high?low:low+" – "+high;
    }
    // Local earnings questions use the dashboard's already filtered rows.
    // Keep amounts in the original currency even in multi-channel answers.
    function reply(context,question,resolve) {
        const q=question.toLowerCase();
        if (!/\b(?:earn(?:ed|s|ings?)?|revenue|income|money|paisa|paise|kamai|kama\w*)\b|कमाई|पैसे|कमाए|कमाया/.test(q)) return null;
        const fail=text=>({error:true,charts:[],text});
        const multiple=!!context.channels;
        if (multiple?context.mode!=="csv":!context.earnings)
            return fail("Public data cannot establish an earnings range. In Channels, open a Studio CSV or use the earnings calculator with your own views and RPM.");
        if (/\b(last|past|before|after|week|month|year|forecast|next|expected|predict\w*|future|will|profit|sponsors?|lifetime|net worth|cpm|rpm|yesterday|today|median|average)\b|[<>]|\d{4}/.test(q))
            return fail("I can sum earnings for the current selection. Set the dashboard filters for your period or uploads first, then ask for total earnings.");
        const match=multiple?resolve(question,context.channels):null;
        if (match?.error) return fail(match.error);
        const group=multiple?(match.chosen.length?match.chosen:context.channels):[context];
        const titles=[...q.matchAll(/["“]([^"”]+)["”]/g)].map(m=>m[1]);
        const prompt=q.replace(/["“]([^"”]+)["”]/g,"");
        const shorts=/\bshorts?\b|शॉर्ट/.test(prompt);
        const videos=/\b(?:long[ -]?form|regular videos?)\b/.test(prompt);
        const filter=shorts && !videos?"Shorts":videos && !shorts?"Videos":"";
        const charts=[],messages=[];
        for (const channel of group) {
            const info=multiple?report(channel,channel.rows,{spread:context.spread}):context.earnings;
            if (!info) continue;
            const items=info.items.filter(i=>(!filter || i.row.format===filter) &&
                (!titles.length || titles.some(t=>i.row.title.toLowerCase().includes(t))));
            const summary=total(items);
            const {reported,count,missing}=summary;
            const name=(multiple?channel.letter+" · "+channel.name+" · ":"")+(filter||"Selected rows");
            if (!items.length || !count) {
                messages.push(name+" · No amounts available. Check the format, RPM and engaged views.");
                continue;
            }
            const value=result=>range(result,channel.currency);
            const ranked=items.filter(i=>valid(i.amount)).sort((a,b)=>b.amount-a.amount);
            const top=ranked[0];
            const assumption=count>reported?" at ±"+info.spread+"% RPM":"";
            messages.push(name+" · "+(missing?"Partial total ":"Total ")+value(summary)+" ("+reported+" from Studio, "+
                (count-reported)+" estimated"+assumption+", "+missing+" missing). Highest at base rates · "+top.row.title+" · "+value(top)+".");
            charts.push({title:name+" · Ranked by base amount ("+(channel.currency||"currency unspecified")+")",type:"bar",key:"amount",
                points:ranked.slice(0,8).map(i=>({label:i.row.title,amount:i.amount,row:i.row,display:value(i),
                    ...(multiple?{letter:channel.letter,rows:[i.row]}:{})}))});
        }
        return {text:messages.join("\n\n"),charts,note:"Current selection only. Use the title filter for one upload."};
    }
    return {input,estimate,total,report,columns,money,range,reply};
})();
if (typeof module!=="undefined") module.exports=Earnings;
