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
        if (groups.length===1) {
            const c=groups[0],individual=c.rows.length===1;
            const shown=profile?"Channel total":individual?"Selected upload":"Selected average";
            return {key,title:individual && !profile?labels[key]:title,entries,profile,leaders:[],partial,coverage,
                leader:first?shown:"Unavailable",result:first?.display||"-",
                gap:profile?"Channel-wide":entries[0].count+" of "+c.rows.length+" measured"};
        }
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
    function findings(groups,metrics,medians,references) {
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
            references.set(notes.at(-1),row);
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
    function focusedFindings(c,parent,metrics,medians,references) {
        const {rows}=c;
        if (!rows.length) return ["No matching uploads for "+name(c)+". Change the filters or clear the chart selection."];
        const notes=[];
        const top=best(rows,"views");
        if (rows.length===1) {
            const r=rows[0];
            notes.push("“"+short(r.title,70)+"”"+(r.date?" was published on "+r.date+" and":"")+
                " has "+format(r.views,"views")+" views."+(Number.isFinite(value(r,"rate"))?
                    " Its interaction rate is "+format(value(r,"rate"),"rate")+".":""));
            references.set(notes.at(-1),r);
            if (parent && parent.rows.length>1) {
                const rest=parent.rows.filter(row=>row!==r);
                const median=measure(rest,"views","median");
                if (median.count) {
                    const gap=r.views-median.amount;
                    const delta=gap===0?"matches":"is "+format(Math.abs(gap),"views")+" views "+(gap>0?"above":"below");
                    notes.push("This upload "+delta+" the median of "+format(median.amount,"views")+
                        " views for the other "+median.count+" filtered "+(median.count===1?"upload":"uploads")+" on this channel.");
                }
                const similar=peers(parent.rows,r);
                if (similar && Math.abs(similar.gap)>=0.01)
                    notes.push("Its interaction rate is "+format(Math.abs(similar.gap),"views")+" percentage points "+
                        (similar.gap>0?"above":"below")+" the median for "+similar.count+" other uploads with similar views.");
            }
        } else {
            const views=metrics.find(m=>m.key==="views");
            const sum=views.entries[0].amount*views.entries[0].count;
            notes.push(name(c)+" averages "+views.result+" views across "+rows.length+
                " uploads. The median is "+medians.result+" views.");
            if (sum>0) notes.push("“"+short(top.title,60)+"” accounts for "+format(100*top.views/sum,"rate")+" of the selected views.");
            if (sum>0) references.set(notes.at(-1),top);
            const interaction=best(rows,"rate");
            if (interaction) {
                const measured=metrics.find(m=>m.key==="rate").entries[0].count;
                notes.push("“"+short(interaction.title,60)+"” "+(measured>1?"has the highest measured interaction rate":"is the only upload with a measured interaction rate")+
                    " ("+format(value(interaction,"rate"),"rate")+").");
                references.set(notes.at(-1),interaction);
            }
        }
        return notes;
    }
    function snapshot(groups,{source,mode,query="",period="All dates",size=20,metric="views",focus="",parent}) {
        const keys=Object.keys(labels).filter(k=>k==="views" || k===metric ||
            groups.some(c=>c.rows.some(r=>Number.isFinite(value(r,k)))));
        const metrics=keys.map(k=>describe(groups,k));
        const profiles=mode==="public"?Object.keys(totals).map(k=>describe(groups,k,true)):[];
        const medians=describe(groups,"views",false,"median");
        const references=new Map();
        const notes=groups.length===1?focusedFindings(groups[0],parent,metrics,medians,references):findings(groups,metrics,medians,references);
        const noteVideos=notes.map(note=>references.get(note));
        return {groups,metrics,profiles,medians,notes,noteVideos,source,mode,query:query.trim(),period,size,metric,focus,
            canExport:groups.some(c=>c.rows.length>0)};
    }
    return {snapshot,best};
})(typeof module!=="undefined"?require("./creator-data.js"):CreatorData,
   typeof module!=="undefined"?require("./channel-data.js"):ChannelData,
   typeof module!=="undefined"?require("./ask-analysis.js"):AskAnalysis);
if (typeof module!=="undefined") module.exports=ChannelInsights;
