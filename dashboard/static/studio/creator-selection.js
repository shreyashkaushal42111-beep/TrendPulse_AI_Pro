"use strict";

// A group holds the actual rows picked on the chart. Titles and dates can
// repeat in Studio exports, so neither is a safe identifier for a video.
const CreatorSelection = (({value,summary,selectRows,matchesFormat})=>{
    const days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday","Undated"];
    const weekday=row=>row.date ? (new Date(row.date).getUTCDay()+6)%7 : 7;
    const empty=()=>({query:"",format:"",period:"0",from:"",to:"",group:null,day:null,band:null,focus:null,capture:null});

    // Use the same view ranges throughout a session. Ties stay together.
    function viewRanges(rows) {
        const values=rows.map(r=>r.views).filter(Number.isFinite).sort((a,b)=>a-b);
        const edges=[...new Set([1,2].map(i=>values[Math.floor(values.length*i/3)]))]
            .filter(n=>n>values[0]);
        if (!edges.length && values[0]<values.at(-1)) edges.push(values.at(-1));
        const fmt=n=>n.toLocaleString("en-US");
        const groups=values.length?[0,...edges].map((lo,i)=>{
            const hi=edges[i]??Infinity;
            const name=!edges.length?"Known views":i===0?"Under "+fmt(hi):
                hi===Infinity?fmt(lo)+"+":lo===hi-1?fmt(lo):fmt(lo)+" – "+fmt(hi-1);
            return {name,includes:n=>Number.isFinite(n)&&n>=lo&&n<hi};
        }):[];
        if (values.length<rows.length) groups.push({name:"Unknown",includes:n=>!Number.isFinite(n)});
        return groups;
    }

    function select(rows,s) {
        const base=selectRows(rows,s.query,Number(s.period)||0).filter(r=>
            matchesFormat(r,s.format) && (!s.from || r.date>=s.from) && (!s.to || (r.date && r.date<=s.to)));
        const byDay=r=>s.day==null || weekday(r)===s.day;
        const byViews=r=>!s.band || s.band.includes(r.views);
        const byGroup=r=>!s.group || s.group.members.has(r);
        const byFocus=r=>!s.focus || s.focus===r;
        const ranked=base.filter(r=>byGroup(r)&&byDay(r)&&byViews(r));
        const filtered=ranked.filter(byFocus);
        const single=filtered.length===1?filtered[0]:null;
        // A capture replaces the counters for the selected video, never adds
        // another copy of it. Avoid leaking a later observation into the chat.
        const idx=s.capture && single ? single.history.indexOf(s.capture) : -1;
        if (idx>=0) {
            const row={...single,...s.capture,observed:s.capture.time,
                history:single.history.slice(0,idx+1),reference:s.capture.time===single.observed?single.reference:{}};
            const visible=[row];
            return {visible,single,ranked:visible,byDate:visible,byDay:visible,byBand:visible};
        }
        return {visible:filtered,single,ranked,
            byDate:s.group?.chart==="timeline"?base.filter(r=>byDay(r)&&byViews(r)&&byFocus(r)):filtered,
            byDay:s.day==null?filtered:base.filter(r=>byViews(r)&&byGroup(r)&&byFocus(r)),
            byBand:!s.band?filtered:base.filter(r=>byDay(r)&&byGroup(r)&&byFocus(r))};
    }

    function batches(rows,key) {
        const ordered=rows.filter(r=>Number.isFinite(value(r,key)));
        const dated=ordered.every(r=>r.date);
        if (dated) ordered.sort((a,b)=>a.date.localeCompare(b.date));
        const step=Math.max(1,Math.ceil(ordered.length/24));
        const points=[];
        for(let i=0;i<ordered.length;i+=step) {
            const items=ordered.slice(i,i+step);
            points.push({items,amount:summary(items,key).amount,start:i+1});
        }
        return {points,dated,step};
    }

    function week(rows,key) {
        const groups=days.map((name,id)=>({name,id,items:[]}));
        for(const row of rows) groups[weekday(row)].items.push(row);
        return groups.filter(g=>g.id!==7 || g.items.length).map(g=>({...g,...summary(g.items,key)}));
    }
    return {empty,viewRanges,select,batches,week,days};
})(typeof module!=="undefined"?require("./creator-data.js"):CreatorData);
if (typeof module!=="undefined") module.exports=CreatorSelection;
