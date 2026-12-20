"use strict";

// A single snapshot drives the insight cards and the downloaded report.
const ChannelInsights=((data,channels,analysis)=>{
    const {labels,peers,value}=data;
    const {measure}=channels;
    const {format}=analysis;
    const totals={subscribers:"Subscribers",views:"Channel views",videos:"Public videos"};
    const short=(text,n=36)=>{
        const chars=Array.from(text.replace(/\s+/g," ").trim());
        return chars.length>n?chars.slice(0,n-1).join("")+"…":chars.join("");
    };
    const name=c=>c.letter+" · "+short(c.name);
    function describe(groups,key,profile=false,stat="average") {
        const title=profile?totals[key]:"Avg. "+labels[key].toLowerCase();
        const entries=groups.map(c=>{
            const metric=profile?{amount:c.publicChannel?.[key],count:1}:measure(c.rows,key,stat);
            const amount=Number.isFinite(metric.amount)?metric.amount:null;
            return {c,amount,count:amount===null?0:metric.count,display:amount===null?"-":format(amount,key)};
        });
        const available=entries.filter(x=>x.amount!==null).sort((a,b)=>b.amount-a.amount);
        const first=available[0];
        // Do not imply a meaningful lead when the values display identically.
        const leaders=available.length<2?[]:available.filter(x=>x.display===first.display);
        const partial=available.length<groups.length;
        const measured=entries.map(x=>x.c.letter+" "+x.count+"/"+x.c.rows.length).join("   ");
        const coverage=profile?available.length+" of "+groups.length+" channels reporting":measured;
        const second=available[1];
        let gap="";
        if (leaders.length===1) {
            const diff=first.amount-second.amount;
            const delta=diff<0.01?"<0.01":format(diff,"views");
            gap=delta+(key==="rate"?" pp":"")+" over "+second.c.letter;
        } else if (leaders.length) gap="Tied at displayed precision";
        else gap=available.length?"Only "+first.c.letter+" reports data":"No measured values";
        return {key,title,entries,profile,leaders,partial,coverage,gap,
            result:leaders.length?first.display:"-",
            leader:leaders.length===1?name(first.c):leaders.length?"Tie · "+leaders.map(x=>x.c.letter).join(", "):"Insufficient data"};
    }
    function best(rows,key) {
        return rows.reduce((top,row)=>{
            const v=value(row,key);
            return Number.isFinite(v) && (!top || v>value(top,key))?row:top;
        },null);
    }
    function findings(groups,metrics,medians) {
        const notes=[];
        const views=metrics.find(m=>m.key==="views"),rate=metrics.find(m=>m.key==="rate");
        const sole=m=>!m?.partial && m?.leaders.length===1?m.leaders[0].c:null;
        const reach=sole(views),response=sole(rate);
        if (reach && response) {
            notes.push(reach===response?
                name(reach)+" leads in both average views and average interaction rate.":
                name(reach)+" leads on average views. "+name(response)+" has the highest average interaction rate.");
        } else if (views.leaders.length>1 && !views.partial) {
            notes.push("Channels "+views.leaders.map(x=>x.c.letter).join(", ")+" share the highest average views ("+views.result+").");
        } else if (reach) {
            notes.push(name(reach)+" has the highest average views ("+views.result+").");
        }
        if (reach && reach.rows.length>=3) {
            const top=best(reach.rows,"views");
            const total=views.leaders[0].amount*views.leaders[0].count;
            const typical=sole(medians);
            const takeaway=typical && typical!==reach?name(typical)+" leads on median views ("+medians.result+").":
                "Channel "+reach.letter+"'s median is "+medians.entries.find(x=>x.c===reach).display+" views per upload.";
            if (total>0) notes.push("One upload accounts for "+format(100*top.views/total,"rate")+
                " of channel "+reach.letter+"'s selected views. "+takeaway);
        }
        // Compare one standout upload with its nearest neighbors in log view count.
        const candidates=response?[response,...groups.filter(c=>c!==response)]:groups;
        for (const c of candidates) {
            const row=best(c.rows,"rate");
            const similar=row && peers(c.rows,row);
            if (!similar || similar.gap<0.01) continue;
            notes.push("Channel "+c.letter+" · “"+short(row.title,48)+"” had a "+format(value(row,"rate"),"rate")+
                " interaction rate, "+format(similar.gap,"views")+" percentage points above the median of "+similar.count+" uploads with similar views on that channel.");
            break;
        }
        const sizes=groups.map(c=>c.rows.length), min=Math.min(...sizes),max=Math.max(...sizes);
        if (min===0) notes.unshift(max?"Some channels have no matching uploads. Broaden the filters before drawing conclusions.":"No uploads match these filters. Clear the title or date filter to compare videos.");
        else if (max===1) notes.unshift("Only one upload per channel matches. Compare more uploads before treating these results as typical.");
        else if (min<3 || min!==max) notes.unshift("The selection has "+(min===max?min:min+" to "+max)+" uploads per channel. A single popular video can shift a small sample's average.");
        if (metrics.some(m=>m.entries.some(x=>x.count<x.c.rows.length)))
            notes.push("Some counts are missing. Averages use only measured uploads, so different metrics can cover different videos.");
        if (!notes.length) notes.push("Compare the channel medians alongside the averages. A large gap can point to a small number of unusually popular videos.");
        return notes.slice(0,3);
    }
    function snapshot(groups,{source,mode,query="",period="All dates",size=20,metric="views"}) {
        const keys=Object.keys(labels).filter(k=>k==="views" || k===metric ||
            groups.some(c=>c.rows.some(r=>Number.isFinite(value(r,k)))));
        const metrics=keys.map(k=>describe(groups,k));
        const profiles=mode==="public"?Object.keys(totals).map(k=>describe(groups,k,true)):[];
        const medians=describe(groups,"views",false,"median");
        const notes=findings(groups,metrics,medians);
        return {groups,metrics,profiles,medians,notes,source,mode,query:query.trim(),period,size,metric,
            canExport:groups.some(c=>c.rows.length>0)};
    }
    return {snapshot,best};
})(typeof module!=="undefined"?require("./creator-data.js"):CreatorData,
   typeof module!=="undefined"?require("./channel-data.js"):ChannelData,
   typeof module!=="undefined"?require("./ask-analysis.js"):AskAnalysis);
if (typeof module!=="undefined") module.exports=ChannelInsights;
