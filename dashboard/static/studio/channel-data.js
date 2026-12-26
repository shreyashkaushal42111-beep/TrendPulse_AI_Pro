"use strict";

const ChannelData=((data,language,analysis)=>{
    const {value,summary,labels,ranking}=data;
    const {format}=analysis;
    const colors=["#b493ff","#58dfc4","#ffb475","#71bbff","#f994bd"];
    const normalize=s=>s.normalize("NFKC").trim().toLowerCase();
    const clip=s=>s.length>68?s.slice(0,67)+"…":s;
    const unit=n=>n===1?"upload":"uploads";
    const limit=colors.length;
    const id=c=>c.publicChannel?.url || normalize(c.name);
    const label=c=>c.letter+" · "+c.name;
    function filter(channels,{query="",days=0,size=20,format=""}={}) {
        const latest=channels.reduce((end,c)=>c.rows.reduce((d,r)=>r.date>d?r.date:d,end),"");
        const start=latest && days ? new Date(Date.parse(latest)-(days-1)*86400000).toISOString().slice(0,10):"";
        const text=normalize(query);
        const groups=channels.map((source,i)=>{
            const all=source.rows.filter(r=>data.matchesFormat(r,format) && (!days || (start && r.date>=start)) &&
                (!text || normalize(r.title).includes(text))).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
            const rows=size?all.slice(0,size):all;
            return {...source,rows,matched:all.length,letter:"ABCDE"[i],color:colors[i]};
        });
        return {start,latest,groups};
    }

    // Letters are assigned before narrowing so a selection of B and D stays B and D.
    // Keep the row objects themselves. Duplicate titles and dates are valid in Studio.
    function selectChannel(selection,letter,origin,additive=false) {
        const current=selection.letters;
        const letters=additive
            ? current.includes(letter)?current.filter(l=>l!==letter):current.concat(letter)
            : !selection.detail && current.length===1 && current[0]===letter?[]:[letter];
        return {letters,origin:letters.length?origin:null,weekday:selection.weekday};
    }
    const weekdays=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
    const dayOf=r=>r.date?(new Date(r.date).getUTCDay()+6)%7:-1;
    function byWeekday(base,weekday) {
        return weekday==null?base:base.map(c=>({...c,rows:c.rows.filter(r=>dayOf(r)===weekday)}));
    }
    function crossFilter(base,selection) {
        const {letters,detail}=selection;
        const channels=letters.length?base.filter(c=>letters.includes(c.letter)):base;
        if (!detail) return {channels,groups:channels};
        const context=detail.origin==="lines" && selection.origin==="lines"?base:channels;
        const parent=context.find(c=>c.letter===detail.letter);
        const selected=new Set(detail.rows);
        const rows=parent?.rows.filter(r=>selected.has(r));
        if (!rows?.length) return {channels,groups:channels};
        return {channels:context,groups:[{...parent,rows}],parent};
    }

    function measure(rows,key,stat="average") {
        const {count,amount}=summary(rows,key);
        if (!count) return {count,amount:null};
        if (stat==="total") return {count,amount};
        if (stat==="median") {
            const sorted=ranking(rows,key);
            const left=value(sorted[Math.floor((count-1)/2)],key);
            const right=value(sorted[Math.floor(count/2)],key);
            return {count,amount:(left+right)/2};
        }
        return {count,amount:rows.reduce((sum,r)=>sum+(value(r,key)??0),0)/count};
    }
    const fail=text=>({error:true,text,charts:[]});
    const escape=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,"\\$&");
    function resolve(q,channels) {
        const names=new Map(), chosen=new Set();
        let error="";
        for (const c of channels) {
            const aliases=[c.name,c.publicChannel?.handle,c.publicChannel?.handle?.slice(1),c.name.replace(/\.csv$/i,"")];
            for (const alias of aliases) {
                if (!alias || [...alias].length<2) continue;
                const key=normalize(alias);
                if (!names.has(key)) names.set(key,new Set());
                names.get(key).add(c);
            }
        }
        function pick(list) {
            if (!list?.size) error="That channel is outside the selection. Add it above or use one of the displayed letters.";
            else if (list.size>1) error="Two channels use that name. Refer to the letters on their labels instead.";
            else chosen.add([...list][0]);
            return " ";
        }
        let text=q.normalize("NFKC").replace(/@[\p{L}\p{M}\p{N}._·-]+/gu,m=>pick(names.get(normalize(m).replace(/\.$/,""))));
        const aliases=[...names.keys()].filter(x=>!x.startsWith("@") && x.length<=160).sort((a,b)=>b.length-a.length);
        if (aliases.length) {
            const match=new RegExp("(?<![\\p{L}\\p{N}_])("+aliases.map(escape).join("|")+")(?![\\p{L}\\p{N}_])","giu");
            text=text.replace(match,word=>pick(names.get(normalize(word))));
        }
        // Treat individual letters as selectors only in explicit comparisons,
        // so a phrase such as "show a graph" does not select channel A.
        const pairs=/\b[a-e]\s*(?:vs\.?|and|versus|&|,|with|aur|और)\s*[a-e]\b/i.test(text);
        if (pairs || /\bchannel\s+[a-e]\b/i.test(text) || /\b(?:compare|for|of|about|vs|between|from)\s+[A-E]\b/.test(text)) {
            text=text.replace(/\b[a-e]\b/gi,(letter,index)=>{
                if (letter==="a" && !pairs && !/channel\s*$/i.test(text.slice(0,index))) return letter;
                const ch=channels.find(c=>c.letter===letter.toUpperCase());
                return pick(ch?new Set([ch]):null);
            });
        }
        return {text:text.replace(/\s+/g," ").trim(),chosen:[...chosen],error};
    }
    function tips(ctx,category) {
        const isPublic=ctx.mode==="public";
        if (ctx.channels.length===1) {
            const count=ctx.channels[0].rows.length;
            if (count===1) return ["Views and likes","Interaction rate","When was it published?"];
            return ["Average views","Top 3 by views",isPublic?"How many subscribers?":"Which topics recur?"];
        }
        const pair=ctx.channels.slice(0,2).map(c=>c.letter).join(" vs ");
        return {
            explore:["Compare average views",isPublic?"Compare subscribers":"Compare likes","Top video from each channel"],
            compare:["Compare views and comments","Compare engagement rates","Median views for "+pair],
            research:["Show views by date","Which topics recur?","How often does each channel post?"],
            plan:["Compare latest videos","What should I test next?","Top 3 by comments per channel"]
        }[category];
    }
    function answer(ctx,q,previous) {
        const {text,chosen,error}=resolve(q,ctx.channels);
        if (error) return fail(error);
        const s=language.normalize(text);
        const all=/\b(all channels|every channel|all of them|sabhi|sab)\b/.test(s);
        const follow=!!previous && /^(and|also|what about|how about|now|their|compare their|plot their|show their|same|instead|then)\b/.test(s);
        const group=chosen.length?chosen:follow&&!all?previous.channels:ctx.channels;
        if (!group.length || !group.every(c=>ctx.channels.includes(c)))
            return fail("The channel list changed. Ask again about the current selection.");
        const cleaned=text.replace(/\b(?:for|from|across|of|in|on|by|per)\s+(?:both |each |all |every |these |the |selected )?channels?\b/gi," ")
            .replace(/\b(?:both|each|every|these|all|selected)\s+channels?\b/gi," ")
            .replace(/\b(?:vs\.?|versus)\b/gi," ").replace(/\s+/g," ").trim();
        const profile=/\b(profiles?|when (?:were|did|was).*(created|start|join))\b/.test(s);
        const plan=language.plan(profile?"Channel profile":cleaned, null,ctx.metric);
        if (plan.op==="unavailable" || plan.op==="switch")
            return fail("This data cannot establish earnings, audience demographics or future results. Ask about the selected uploads and their reported metrics.");
        if (/\b(why|cause|caused|kyu|kyun)\b/.test(s))
            return fail("Counts alone cannot explain why a video performed differently. Compare views and comments, then inspect the titles or opening scenes.");
        if (/\b(earnings|growth|grew|grow|growing|change|increase|decline|gained|gaining|lost|faster)\b/.test(s) && !/\b(ideas|suggest|should|tips)\b/.test(s))
            return fail("I only have one reading per upload here. Compare counts by publication date, or open a recorded video in Channels to check for multiple observations.");
        const rawKeys=[...new Set(s.match(/\b(views|likes|comments|rate|hours|impressions|subscribers)\b/g)||[])];
        const last=s.match(/\b(?:last|latest|recent|newest|past)\s+(\d+)\s+(?:uploads?|videos?)\b/);
        const carry=follow&&!chosen.length&&!all&&!plan.days&&!plan.dates?.length&&!plan.periods?.length&&!last;
        const recent=last?Number(last[1]):carry?previous.recent:0;
        const again=follow && !chosen.length && previous.byGroup && /\b(their|those|these|them|its)\b/.test(s);
        const restrict=plan.days||plan.dates?.length||plan.periods?.length||plan.terms?.length||plan.rules?.length;
        const periodDays=plan.days||(carry?previous.periodDays:0);
        if (periodDays>36500) return fail("Try a shorter date window.");
        const start=periodDays&&ctx.latest?new Date(Date.parse(ctx.latest)-(periodDays-1)*86400000).toISOString().slice(0,10):"";
        if (periodDays && !start) return fail("These uploads do not have publication dates.");
        const within=group.map(c=>{
            let rows=again?previous.byGroup.get(c)?.targets||[]:c.rows;
            if (start) rows=rows.filter(r=>r.date>=start);
            if (recent) rows=rows.slice(0,recent);
            return {...c,rows};
        });
        const result={channels:group,recent,periodDays,charts:[],text:"",note:"",plan};
        const nameOf=c=>clip(label(c));
        const isPublic=ctx.mode==="public";
        const wholeViews=/\b(channel views|lifetime views|all time views|total channel views|channel total views|views on (?:the |each )?channel)\b/.test(s) ||
            (/\btotal views\b/.test(s) && !/\b(uploads?|video|videos|last|recent|selected|filtered)\b/.test(s));
        const wholeVideos=/\b(public videos|channel video count|total (videos|uploads)|how many (videos|uploads))\b/.test(s);
        const perUpload=/\b(per video|per upload|gained|which video|which upload|video subscribers)\b/.test(s);
        const totals=isPublic && (wholeViews||wholeVideos||rawKeys.includes("subscribers")) && !restrict && !recent && !periodDays;
        if (isPublic && rawKeys.includes("subscribers") && (!totals || perUpload))
            return fail("YouTube reports a current channel subscriber count here. Video-level subscriber changes require Studio CSVs.");
        if (!isPublic && /\b(lifetime|channel views|public channel totals)\b/.test(s))
            return fail("Lifetime channel figures require a public YouTube lookup. This source only covers the selected uploads.");
        const detailed=(!totals && !last && !again && (
            ["frequency","weekdays","profile","identity","created","published","suggest","topics","trend","related","ratio","latest","periods","calendar","count"].includes(plan.op) ||
            /\b(top \d+|bottom \d+|top video|top upload|best video|best upload|most views on a video|most viewed video|most viewed upload|highest viewed|most liked video|most popular video|what should|which video)\b/.test(s))) ||
            (!!restrict && !periodDays) || (follow && previous.byGroup && !again && !chosen.length);

        if (detailed) {
            const messages=[], notes=new Set();
            const byGroup=new Map();
            for (const [i,c] of within.entries()) {
                const single={...c,metric:ctx.metric};
                const prompt=(profile?"Channel profile":cleaned||"Summary").replace(/\btop video\b/i,"top 1 video")
                    .replace(/\bcompare latest videos\b/i,"latest 1 video");
                const a=analysis.answer(single,prompt,follow?previous?.byGroup?.get(group[i]):null);
                messages.push(nameOf(c)+" — "+a.text);
                if (a.error) continue;
                byGroup.set(group[i],a);
                if (a.note) notes.add(a.note);
                for (const chart of a.charts.slice(0,2)) {
                    result.charts.push({...chart,title:nameOf(c)+" · "+chart.title,
                        points:chart.points.map(p=>({...p,letter:c.letter,color:c.color,
                            rows:p.row?[p.row]:p.rows||null}))});
                }
            }
            result.text=messages.join("\n\n");
            result.note=[...notes].join(" ");
            if (!byGroup.size) result.error=true;
            else result.byGroup=byGroup;
            return result;
        }
        const general=/\b(compare|comparison|summary|overview|performance|stats|breakdown|graph|chart|details|best|better|top|popular|kaun|kiska|dono)\b/.test(s);
        if (!general && !rawKeys.length && !wholeVideos && !follow && !chosen.length)
            return fail("Try “Compare average views”, “Top 3 videos by comments” or “Show views by date”. Use @handles or A vs B to choose a subset.");
        const metrics=rawKeys.length?rawKeys:follow&&previous.keys?[...previous.keys]:
            wholeVideos?[]:[ctx.metric||"views","likes","comments"].filter((k,i,a)=>a.indexOf(k)===i);
        if (wholeVideos && !metrics.includes("videos")) metrics.push("videos");
        const stat=plan.stats||(/\b(average|mean|avg)\b/.test(s)?"average":
            /\b(total|sum)\b/.test(s)&&!totals?"total":follow?previous.stat||"average":"average");
        result.stat=stat;
        result.keys=[...metrics];
        const messages=[], notes=new Set();
        const profileLabels={subscribers:"Subscribers",views:"Channel views",videos:"Public videos"};
        const high=/\b(more|most|highest|max|largest|highest|better|higher|top|best|leads|bigger)\b/.test(s);
        const low=/\b(least|minimum|lowest|smaller|fewer|bottom|less|lower)\b/.test(s);
        for (const key of metrics) {
            const profile=totals && (key==="subscribers" || (key==="views"&&wholeViews) || key==="videos");
            const count=key==="videos" && !profile;
            const title=profile?profileLabels[key]:count?"Matching uploads":
                (stat==="total"&&key==="rate"?"Overall":stat[0].toUpperCase()+stat.slice(1))+" "+labels[key].toLowerCase();
            const points=[], readings=[];
            for (const c of within) {
                const row=profile?{amount:c.publicChannel[key]}:count?{amount:c.rows.length}:measure(c.rows,key,stat);
                const amount=row.amount;
                const n=profile||count?"":" ("+row.count+" of "+c.rows.length+")";
                readings.push(nameOf(c)+" · "+format(amount,key)+n);
                if (Number.isFinite(amount)) points.push({label:nameOf(c)+n,amount,color:c.color,url:profile?c.publicChannel.url:"",
                    letter:c.letter,rows:!profile && (recent || periodDays || again)?c.rows:null});
            }
            let line=title+" — "+readings.join(" / ")+".";
            if ((high||low) && points.length>1 && points.length===within.length) {
                const extremum=(low?Math.min:Math.max)(...points.map(p=>p.amount));
                const displayed=format(extremum,key);
                const matching=within.filter((c,i)=>format(points[i].amount,key)===displayed);
                const winners=new Intl.ListFormat("en").format(matching.map(c=>clip(c.name)));
                const rank=profile||count?(low?"fewest":"most"):(low?"lowest":"highest");
                const verb=matching.length>1?" tie for the ":" has the ";
                line=winners+verb+rank+" "+title.toLowerCase()+" ("+displayed+").\n"+readings.join("\n");
            }
            if (points.length===2 && within.length===2 && /\b(gap|difference|how much more)\b/.test(s)) {
                const gap=Math.abs(points[0].amount-points[1].amount);
                line+=" Difference · "+format(gap,"number")+(key==="rate"?" percentage points":"")+".";
            }
            messages.push(line);
            if (profile) notes.add("YouTube channel totals ignore video filters.");
            else if (!count) notes.add("“8 of 10” means 8 of the 10 selected videos reported this number.");
            if (points.length) result.charts.push({title,key,points,type:"bar"});
            else notes.add("No "+title.toLowerCase()+" values in this source.");
        }
        if (recent) notes.add("Using up to the latest "+recent+" uploads per channel.");
        if (start) notes.add("Publication window · "+start+" to "+ctx.latest+".");
        if (metrics.includes("rate")) notes.add("Interaction rate = (likes + comments) ÷ positive views × 100.");
        result.text=messages.join("\n\n");
        result.note=[...notes].join(" ");
        return result;
    }
    return {id,limit,filter,selectChannel,crossFilter,weekdays,dayOf,byWeekday,measure,answer,tips,resolve,label};
})(typeof module!=="undefined"?require("./creator-data.js"):CreatorData,
   typeof module!=="undefined"?require("./ask-language.js"):AskLanguage,
   typeof module!=="undefined"?require("./ask-analysis.js"):AskAnalysis);
if (typeof module!=="undefined") module.exports=ChannelData;
