"use strict";

const AskAnalysis = ((data,language) => {
    const {labels,value,ranking,summary,titleSignal}=data;
    const number=new Intl.NumberFormat("en",{maximumFractionDigits:2});
    const format=(v,k)=>Number.isFinite(v)?(k==="rate"?v.toFixed(2)+"%":number.format(v)):"unavailable";
    const prettyDate=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-GB",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"});
    const metric=k=>labels[k].toLowerCase();
    const matches=(v,{cmp,n})=>Number.isFinite(v) && ({">":v>n,"<":v<n,">=":v>=n,"<=":v<=n,"=":v===n})[cmp];
    const problem=text=>({text,charts:[],error:true});
    const unique=rows=>[...new Set(rows)];
    const day=86400000;
    const iso=t=>new Date(t).toISOString().slice(0,10);
    const clip=(s,max=105)=>s.length<=max?s:s.slice(0,max-1)+"…";
    const name=r=>r.title || r.date;
    function aggregate(rows,k,stat) {
        const {amount,count}=summary(rows,k);
        if (!count) return null;
        if (stat==="median") {
            const sorted=ranking(rows,k);
            return (value(sorted[Math.floor(count/2)],k)+value(sorted[Math.floor((count-1)/2)],k))/2;
        }
        if (stat!=="average") return amount;
        const sum=rows.reduce((n,r)=>n+(value(r,k)??0),0);
        return sum/count;
    }
    const stop=new Set(("an and are be for how i in is it me of on or the this to we what with you your from official " +
        "video videos full live new shorts sample youtube ft part episode trending viral latest that has").split(" "));
    function words(row) {
        return new Set(row.words || language.tokens(row.title).filter(w=>w.length>2 && !stop.has(w) && !/^\d+$/.test(w)));
    }
    function vocabulary(rows) {
        const counts=new Map();
        for (const row of rows) for (const t of words(row)) counts.set(t,(counts.get(t)||0)+1);
        return counts;
    }
    // Find related titles using cosine similarity. We display the source counts and
    // the shared words, never an invented channel quality or audience score.
    function similar(rows,seed) {
        const freq=vocabulary(rows), terms=words(seed);
        const weight=w=>(1+Math.log((1+rows.length)/(1+freq.get(w))))**2;
        const norm=ts=>Math.sqrt([...ts].reduce((n,w)=>n+weight(w),0));
        const size=norm(terms);
        if (!size) return [];
        return rows.filter(r=>r!==seed).map(row=>{
            const other=words(row), common=[...other].filter(w=>terms.has(w));
            const dot=common.reduce((n,w)=>n+weight(w),0);
            return {row,common,score:dot?dot/(size*norm(other)):0};
        }).filter(m=>m.score>0).sort((a,b)=>b.score-a.score);
    }
    const point=(label,amount,row)=>({label,amount,url:row?.url||"",date:row?.date||"",
        row:row?.title?row:null,rows:Array.isArray(row)?row:null});
    const series=(title,key,points,type="bar")=>({title,key,points,type});
    function groupDate(d,group) {
        if (group==="month") return d.slice(0,7);
        if (group==="week") return iso(Date.parse(d)-((new Date(d).getUTCDay()+6)%7)*day);
        return d;
    }
    function timeline(rows,plan,daily,notes) {
        const captures=rows.length===1 && rows[0].history?.length>1 ? rows[0].history:null;
        const dated=rows.filter(r=>r.date).sort((a,b)=>a.date.localeCompare(b.date));
        if (!captures && dated.length<2)
            return problem("A trend needs at least two dated observations. Try a longer selection or a daily Studio export.");
        if (!captures && !daily && plan.change && !plan.group)
            return problem("Each upload has one cumulative count in this view. To measure growth, select a video with multiple captures or open daily Studio totals. For a comparison, ask for views by upload date.");
        if (!captures && dated.length<rows.length) notes.push((rows.length-dated.length)+" undated rows excluded.");
        const group=plan.group || "day";
        const buckets=new Map();
        for (const row of captures||dated) {
            const key=captures?row.time:groupDate(row.date,group);
            if (!buckets.has(key)) buckets.set(key,[]);
            buckets.get(key).push(row);
        }
        const charts=[],answers=[];
        for (const k of plan.keys) {
            const label=(plan.stats==="average"?"Average ":plan.stats==="median"?"Median ":"")+metric(k);
            const points=[];
            for (const [key,batch] of buckets) {
                const n=aggregate(batch,k,plan.stats);
                const caption=captures?prettyDate(key.slice(0,10))+" · "+key.slice(11,16)+" IST":
                    group==="month"?key:(group==="week"?"Week of ":"")+prettyDate(key);
                if (Number.isFinite(n)) {
                    const entry=point(caption,n,captures?rows:batch);
                    if (captures) entry.capture=batch[0];
                    points.push(entry);
                }
            }
            if (points.length<2) return problem("I need at least two distinct dates with measured "+metric(k)+". Try a wider selection.");
            const start=points[0],end=points.at(-1);
            const peak=points.reduce((a,b)=>a.amount>=b.amount?a:b);
            answers.push("Peak "+label+" reached "+format(peak.amount,k)+" on "+peak.label+".");
            if (plan.change || captures || daily) {
                const diff=end.amount-start.amount;
                answers.push("From "+start.label+" to "+end.label+", "+label+" changed by "+
                    (diff>0?"+":"")+format(diff,k==="rate"?"points":k)+(k==="rate"?" percentage points":"")+".");
            }
            if (points.length>36) notes.push("The chart shows the last 36 measured points.");
            charts.push(series(label+" by "+(captures?"capture":group),k,points.slice(-36),"line"));
        }
        notes.push(captures?"Recorded observations in IST.":daily?"Measured dates only. Gaps are not zeros.":
            "Cumulative counts grouped by publication date. This does not measure views earned on those days.");
        return {text:answers.join(" "),charts};
    }

    function answer(context,question,previous=null) {
        const {daily,publicChannel,overview}=context;
        let rows=context.rows;
        if (!rows.length) return problem("No rows match the dashboard filters. Reset them or select another channel.");
        // Only the current public handle can be mentioned directly. Never resolve
        // another channel or make a network request from a chat message.
        const handle=publicChannel?.handle?.normalize("NFC").toLowerCase();
        const scoped=question.replace(/@[\p{L}\p{M}\p{N}._·-]+/gu,mention=>
            handle && mention.normalize("NFC").toLowerCase().replace(/\.$/,"")===handle?"this channel":mention);
        const onlyShorts=/\bshorts\b/i.test(scoped) && !/["“”#]/.test(scoped);
        if (onlyShorts) {
            rows=rows.filter(r=>r.format==="Shorts");
            if (!rows.length) return problem("No uploads identified as Shorts in this selection. Use a Studio CSV with Content type. The #Shorts title filter only searches for a tag.");
        }
        const plan=language.plan(onlyShorts?scoped.replace(/\bshorts\b/ig,"uploads"):scoped,previous,context.metric);
        const {op,keys,terms}=plan;
        if (op==="redraw") return previous;
        if (op==="clarify") return {...problem("What would you like to compare? Try “Top 3 by views”, “Average likes” or “Show comments by date”. Put a title or keyword in quotes to search for it."),clarify:true};
        if (op==="unavailable") return problem("That information is unavailable in this selection. I can check recorded metrics, titles and dates. I can’t infer earnings, private audience details or future results.");
        if (op==="switch") return problem("To change the channel, use Find on YouTube on the Channels page. I only read the current selection.");
        const k=keys?.[0], notes=onlyShorts?["Shorts only."]:[], charts=[];
        const unit=n=>daily?(n===1?"day":"days"):(n===1?"video":"videos");
        const caption=r=>daily?prettyDate(r.date):name(r);
        const limit=Math.min(20,plan.limit||(plan.target===-1?previous.targets.length:5));
        const finish=(text,targets=[],figures=charts)=>{
            const note=unique(notes).join(" ");
            return {text,charts:figures,note,plan,targets};
        };
        if (op==="identity" || op==="created" || op==="profile") {
            const channels=overview?unique(rows.map(r=>r.channel_name)):null;
            if (channels?.length>1) return finish("You’re exploring "+channels.length+" channels in the India archive. Choose a channel to narrow this conversation.");
            if (op==="created" && !publicChannel?.created)
                return problem("The channel creation date is unavailable here. Try a public @handle lookup. The oldest visible video alone cannot establish the channel start date.");
            if (!publicChannel) return finish("You’re viewing "+(channels?.[0]||context.name)+" · "+rows.length+" "+unit(rows.length)+
                " in this selection. Look up a public handle to see a channel profile.");
            const profile=[context.name+(publicChannel.handle?" ("+publicChannel.handle+")":"")+"."];
            if (publicChannel.created) profile.push("This channel was created on "+prettyDate(publicChannel.created)+" UTC.");
            if (op!=="created") {
                if (Number.isFinite(publicChannel.subscribers))
                    profile.push("YouTube reports "+format(publicChannel.subscribers,"subscribers")+" subscribers.");
                if (publicChannel.description)
                    profile.push("From the channel description — “"+clip(publicChannel.description.trim(),280)+"”");
            }
            notes.push("Source · Public YouTube channel profile. Video filters do not change these details.");
            return finish(profile.join(" "));
        }
        const measured=(subset,key)=>subset.filter(r=>Number.isFinite(value(r,key)));
        const counts=(list,fields)=>fields.map(key=>format(summary(list,key).amount,key)+" "+metric(key)).join(" · ");
        function graph(list,key,title) {
            const points=measured(list,key).slice(0,limit).map(r=>point(caption(r),value(r,key),r));
            if (points.length) charts.push(series(title||labels[key]+" by "+(daily?"date":"video"),key,points));
        }
        const unavailable=key=>problem("I don’t have "+metric(key)+" for this selection. "+
            (key==="rate"?"Interaction rate needs views above zero, likes and comments on the same row.":
            key==="subscribers"&&publicChannel?"The public subscriber count is hidden.":"Choose another metric or open a Studio CSV containing "+labels[key]+"."));

        // A request for a channel-wide value is a separate operation. Never
        // present the sum of a filtered sample as a channel's lifetime total.
        const whole=plan.channel && /\b(total|all time|lifetime|channel views|channel subscribers|how many)\b/.test(plan.text);
        if (publicChannel && k==="subscribers" && (plan.isVideo || plan.target || plan.days || terms.length ||
            op==="ratio" || /\b(gain|gain\w+|lost|loss|growth|new|change|increase|decrease|per|grows?)\b/.test(plan.text)))
            return problem("The public channel only reports its current subscriber total. A Studio export is needed for subscriber changes by video or date.");
        if (publicChannel && !plan.rules.length && !terms.length && !plan.days && !plan.periods.length && !plan.dates.length && (
            (k==="subscribers"&&!plan.isVideo) || (whole && !plan.isVideo && ["total","summary"].includes(op)) ||
            (op==="count" && whole))) {
            if (plan.change || plan.group || /\b(gained|lost|growth)\b/.test(plan.text)) return problem("I only have a current public channel total. A Studio export is needed for subscriber changes.");
            const wanted=op==="count"?["videos"]:keys;
            const titles={subscribers:"subscribers",videos:"public videos",views:"channel views"};
            const unknown=wanted.find(key=>!Number.isFinite(publicChannel[key]));
            if (unknown) return unavailable(unknown);
            notes.push("Public channel totals from YouTube. Video filters do not change these figures.");
            for (const key of wanted) charts.push(series("YouTube · "+titles[key],key,[point(context.name,publicChannel[key],publicChannel)]));
            return finish(context.name+" has "+wanted.map(key=>format(publicChannel[key],key)+" "+titles[key]).join(" and ")+".");
        }
        if (!publicChannel && whole && !daily && !plan.isVideo && op==="total" && k==="views")
            notes.push("This is only the selection total. Lifetime channel totals require a public channel lookup.");
        if (plan.target) {
            const selected=previous.targets;
            rows=plan.target===-1?selected:selected.slice(plan.target-1,plan.target);
            if (!rows.length) return problem("I couldn’t identify that result. Quote the title or choose a video on the dashboard.");
            notes.push("Using "+rows.length+" "+unit(rows.length)+" from the last answer.");
        }
        const base=rows;
        if (terms.length && daily) return problem("This file has daily totals only. Use a video table for title questions.");
        let matchesByTerm=[];
        if (terms.length) {
            const groups=terms.map(t=>rows.filter(r=>r.title.toLowerCase().includes(t.toLowerCase()) ||
                (overview && r.channel_name?.toLowerCase().includes(t.toLowerCase()))));
            const missing=groups.findIndex(g=>!g.length);
            if (missing>=0) return problem("No match for “"+terms[missing]+"” in this selection. Check spelling or broaden the filters.");
            rows=unique(groups.flat());
            matchesByTerm=groups;
            notes.push("Matched "+terms.map(t=>"“"+t+"”").join(" or ")+".");
        }
        const lastDate=rows.reduce((d,r)=>r.date>d?r.date:d,"");
        if (plan.periods.length) {
            if (!lastDate) return problem("I need dated entries to filter by month or year.");
            const groups=plan.periods.map(period=>{
                let {year,month,label}=period;
                if (period.offset!==undefined) {
                    const date=new Date(lastDate.slice(0,7)+"-01");
                    date.setUTCMonth(date.getUTCMonth()+period.offset);
                    [year,month]=date.toISOString().split("-");
                    label=year+"-"+month;
                }
                const selected=rows.filter(r=>r.date && (!year || r.date.startsWith(year)) && (!month || r.date.slice(5,7)===month));
                return {label,selected};
            });
            const missing=groups.find(g=>!g.selected.length);
            if (missing) return problem("No dated entries for "+missing.label+" in this selection.");
            notes.push(daily?"Grouped by recorded date.":"Grouped by publication date using cumulative video counts.");
            if (groups.length===2) {
                if (plan.rules.length) return problem("Narrow the dashboard selection before comparing months.");
                const totals=[];
                for (const key of keys) {
                    const points=groups.map(g=>point(g.label,aggregate(g.selected,key,plan.stats),g.selected));
                    if (points.some(p=>p.amount===null)) return unavailable(key);
                    const stat=plan.stats||"total";
                    charts.push(series(stat+" "+metric(key),key,points));
                    totals.push(stat+" "+metric(key)+" · "+points.map(p=>p.label+" "+format(p.amount,key)).join(" vs "));
                }
                return finish("Comparison of "+totals.join(" / ")+".",unique(groups.flatMap(g=>g.selected)));
            }
            rows=groups[0].selected;
            notes.push("Date filter · "+groups[0].label+".");
        }
        if (plan.dates.length) {
            if (plan.dates.some(d=>!data.dateKey(d))) return problem("Use valid dates such as 2026-06-19.");
            const [start,end]=plan.dates;
            const after=/\b(since|from)\b/.test(plan.text),before=/\b(until|through)\b/.test(plan.text);
            rows=rows.filter(r=>r.date && (end?r.date>=start&&r.date<=end:after?r.date>=start:before?r.date<=start:
                /\bafter\b/.test(plan.text)?r.date>start:/\bbefore\b/.test(plan.text)?r.date<start:r.date===start));
            notes.push("Date filter · "+plan.dates.join(" to ")+".");
        }
        if (plan.days) {
            if (!lastDate || plan.days>36500) return problem("This window needs usable dates and a range of up to 36,500 days.");
            const start=Date.parse(lastDate)-(plan.days-1)*day;
            const prior=rows.filter(r=>r.date>=iso(start-plan.days*day) && r.date<iso(start));
            rows=rows.filter(r=>r.date>=iso(start));
            notes.push("Window · "+iso(start)+" to "+lastDate+".");
            if (op==="periods") {
                if (!prior.length||!rows.length) return problem("Both periods need observations. Widen the dashboard filters or choose shorter windows.");
                if (plan.rules.length) return problem("Compare the two time windows first, or narrow the dashboard selection before comparing.");
                const a=aggregate(prior,k,plan.stats),b=aggregate(rows,k,plan.stats);
                if (a===null || b===null) return unavailable(k);
                charts.push(series(labels[k]+" · "+plan.days+"-day periods",k,[point("Previous",a,prior),point("Latest",b,rows)]));
                if (!daily) notes.push("Grouped by upload date using cumulative counts.");
                return finish("Previous "+plan.days+" days ("+prior.length+" "+unit(prior.length)+") · "+format(a,k)+
                    " "+metric(k)+". Latest "+plan.days+" days ("+rows.length+" "+unit(rows.length)+") · "+format(b,k)+" "+metric(k)+".",rows);
            }
        }
        for (const rule of plan.rules) {
            if (!measured(rows,rule.key).length) return unavailable(rule.key);
            rows=rows.filter(r=>matches(value(r,rule.key),rule));
            notes.push(labels[rule.key]+" "+rule.cmp+" "+format(rule.n,rule.key)+".");
        }
        if (!rows.length) return problem("No "+unit(0)+" matched these conditions in the current selection.");
        if (plan.compare && terms.length>1 && matchesByTerm.some(group=>group.length>1)) {
            const allowed=new Set(rows);
            const groups=matchesByTerm.map(group=>group.filter(r=>allowed.has(r)));
            if (groups.some(group=>!group.length)) return problem("Every topic needs at least one match after applying these conditions.");
            if (groups.reduce((total,group)=>total+group.length,0)>rows.length)
                notes.push("An upload that matches both terms appears in both groups.");
            const stat=plan.stats||"total";
            const comparisons=[];
            for (const key of keys) {
                const points=groups.map((group,i)=>point(terms[i]+" ("+measured(group,key).length+")",aggregate(group,key,stat),group));
                if (points.some(p=>p.amount===null)) return unavailable(key);
                charts.push(series(stat+" "+metric(key)+" by matched term",key,points));
                comparisons.push(stat+" "+metric(key)+" · "+points.map(p=>p.label+" "+format(p.amount,key)).join(" vs "));
            }
            notes.push("Parentheses show the number of measured videos in each group.");
            return finish("Comparison of "+comparisons.join(" / ")+".",rows);
        }
        if (op==="published") {
            const dated=rows.filter(r=>r.date).sort((a,b)=>b.date.localeCompare(a.date));
            if (!dated.length || daily) return problem("A publication date requires a video table with dated uploads.");
            const picks=dated.slice(0,limit);
            graph(picks,k,"Published most recently · "+metric(k));
            return finish("“"+clip(picks[0].title)+"” was published on "+prettyDate(picks[0].date)+"."+
                (dated.length>1?" This is the latest matching upload.":"") ,picks);
        }
        if (op==="weekdays") {
            const names=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
            const buckets=names.map(()=>[]);
            for (const r of measured(rows,k)) if (r.date) buckets[(new Date(r.date).getUTCDay()+6)%7].push(r);
            const stat=plan.stats||"average";
            const points=buckets.map((batch,i)=>point(names[i]+" ("+batch.length+")",aggregate(batch,k,stat),batch))
                .filter(p=>p.amount!==null).sort((a,b)=>plan.low?a.amount-b.amount:b.amount-a.amount);
            if (points.length<2) return problem("I need measured data on at least two weekdays to compare them.");
            charts.push(series(stat+" "+metric(k)+" by weekday",k,points));
            notes.push("Parentheses show sample sizes. "+(daily?"These are the recorded days.":"Counts are grouped by publication day. Different video ages can affect the comparison."));
            return finish(points[0].label+" had the "+(plan.low?"lowest":"highest")+" "+stat+" "+metric(k)+" at "+
                format(points[0].amount,k)+". A weekday comparison cannot establish an ideal posting time.",rows);
        }
        if (op==="frequency") {
            if (daily) return problem("This export has daily figures, not individual upload dates. Choose a video table for publishing frequency.");
            const dated=rows.filter(r=>r.date).sort((a,b)=>a.date.localeCompare(b.date));
            if (dated.length<2) return problem("I need at least two uploads with dates to compare posting frequency.");
            const elapsed=(Date.parse(dated.at(-1).date)-Date.parse(dated[0].date))/day;
            const byWeek=new Map();
            for (const r of dated) {
                const key=groupDate(r.date,"week");
                if (!byWeek.has(key)) byWeek.set(key,[]);
                byWeek.get(key).push(r);
            }
            charts.push(series("Uploads by week · latest 12 active weeks","videos",
                [...byWeek].slice(-12).map(([d,batch])=>point("Week of "+prettyDate(d),batch.length,batch))));
            notes.push("Uses dated uploads in the selection. Missing uploads can make the gaps look longer.");
            return finish(dated.length+" uploads from "+prettyDate(dated[0].date)+" to "+prettyDate(dated.at(-1).date)+
                ". The average gap between uploads was "+number.format(elapsed/(dated.length-1))+" days.",dated);
        }
        if (op==="countChannels" || op==="channels") {
            if (!overview) return finish("This dashboard covers a single channel. Open Overview to explore multiple channels.");
            const channels=new Map();
            for (const r of rows) channels.set(r.channel_name,(channels.get(r.channel_name)||0)+1);
            const entries=[...channels].sort((a,b)=>b[1]-a[1]).slice(0,limit);
            if (plan.explicitKeys) return problem("I can count uploads by channel here. Use the channel filter to explore individual videos by "+metric(k)+".");
            charts.push(series("Videos in the selection","videos",entries.map(([c,n])=>point(c,n))));
            return finish(channels.size+" distinct channel names across "+rows.length+" videos. "+entries[0][0]+" appears most often ("+entries[0][1]+").");
        }

        if (op==="topics" || op==="related") {
            if (daily) return problem("Daily totals don’t contain video titles. Open a video table to explore topics.");
            if (op==="topics") {
                if (plan.explicitKeys) {
                    const groups=new Map();
                    for (const row of measured(rows,k)) for (const word of words(row)) {
                        if (!groups.has(word)) groups.set(word,[]);
                        groups.get(word).push(row);
                    }
                    const stat=plan.stats||"average";
                    const sorted=[...groups].filter(([,items])=>items.length>=2)
                        .map(([term,items])=>({term,items,amount:aggregate(items,k,stat)}))
                        .sort((a,b)=>plan.low?a.amount-b.amount:b.amount-a.amount);
                    if (!sorted.length) return problem("I need at least two titles sharing a keyword with measured "+metric(k)+". Try a wider selection.");
                    const first=sorted[0];
                    charts.push(series(stat+" "+metric(k)+" by repeated title word",k,sorted.slice(0,limit).map(
                        g=>point(g.term+" ("+g.items.length+")",g.amount,g.items))));
                    notes.push("Each word appears in at least two measured uploads. Titles can appear under several words. These matches cannot establish audience interests.");
                    return finish("“"+clip(first.term)+"” has the "+(plan.low?"lowest":"highest")+" "+stat+" "+metric(k)+
                        " at "+format(first.amount,k)+" across "+first.items.length+" matching uploads.",first.items);
                }
                const top=[...vocabulary(rows)].sort((a,b)=>b[1]-a[1]).slice(0,limit);
                if (!top.length) return problem("There aren’t enough distinctive title words in this selection.");
                const batches=new Map(top.map(([word])=>[word,[]]));
                for (const row of rows) for (const term of words(row)) batches.get(term)?.push(row);
                charts.push(series("Titles containing each word","videos",top.map(([word,n])=>point(word,n,batches.get(word)))));
                notes.push("Title mentions only. A repeated word counts once per upload.");
                return finish("“"+top[0][0]+"” appears in "+top[0][1]+" of "+rows.length+" titles. "+
                    "Try asking for top videos mentioning “"+top[0][0]+"”.");
            }
            const seed=terms.length?rows[0]:previous?.targets?.[0] || ranking(rows,k)[0] || rows[0];
            const pool=context.rows.includes(seed)?context.rows:base;
            const hits=similar(pool,seed).slice(0,limit);
            if (!hits.length) return problem("No other titles in this selection share distinctive words with the reference. Clear the video selection or broaden the filters.");
            const picks=hits.map(h=>h.row);
            graph(picks,k,"Related titles · "+metric(k));
            notes.push("Ordered by TF-IDF title similarity within this selection.");
            return finish("For “"+clip(seed.title)+"”, the closest title is “"+clip(picks[0].title)+"”. They share “"+
                hits[0].common.slice(0,3).join("”, “")+"”.",picks);
        }
        if (op==="ties") {
            const ranked=ranking(rows,k);
            if (!ranked.length) return unavailable(k);
            const amount=value(plan.low?ranked.at(-1):ranked[0],k);
            const picks=ranked.filter(r=>value(r,k)===amount);
            graph(picks,k);
            return finish(picks.length+" "+unit(picks.length)+" at the "+(plan.low?"lowest":"highest")+
                " value · "+format(amount,k)+" "+metric(k)+".",picks);
        }
        if (op==="count") {
            if (daily && plan.isVideo) return problem("This export contains daily totals. It cannot count individual videos.");
            graph(ranking(rows,k),k);
            return finish(rows.length+" "+unit(rows.length)+" matched out of "+context.rows.length+" in the selection.",rows);
        }
        for (const key of keys) {
            const count=measured(rows,key).length;
            if (!count && !["summary","suggest"].includes(op)) return unavailable(key);
            if (count && count<rows.length) notes.push(labels[key]+" available for "+count+" of "+rows.length+".");
            if (key==="rate") notes.push("Interaction rate = (likes + comments) ÷ views × 100. Only complete rows with positive views count.");
        }
        if (op==="trend") {
            const result=timeline(rows,plan,daily,notes);
            return result.error?result:finish(result.text,rows,result.charts);
        }
        if (op==="ratio") {
            const usable=measured(rows,k).filter(r=>r.views>0);
            if (!usable.length) return problem("This ratio requires positive views and a measured "+metric(k)+" count.");
            const ratio=r=>plan.per*value(r,k)/r.views;
            const sorted=usable.sort((a,b)=>plan.low?ratio(a)-ratio(b):ratio(b)-ratio(a));
            const label=metric(k)+" per "+plan.per+" views";
            const overall=plan.stats==="average"?sorted.reduce((n,r)=>n+ratio(r),0)/sorted.length:
                plan.per*summary(usable,k).amount/summary(usable,"views").amount;
            const leader=sorted[0];
            charts.push(series(label,k,sorted.slice(0,limit).map(r=>point(caption(r),ratio(r),r))));
            notes.push("Based on "+usable.length+" complete "+unit(usable.length)+" with positive views.");
            return finish((plan.stats==="average"?"Average across rows":"Overall")+" · "+format(overall,k)+" "+label+
                ". "+(plan.low?"Lowest":"Highest")+" · “"+clip(caption(leader))+"” with "+format(ratio(leader),k)+".",sorted.slice(0,limit));
        }
        if (op==="summary" || op==="suggest") {
            const ranked=ranking(rows,"views");
            if (!ranked.length) return unavailable("views");
            const leader=ranked[0];
            const fields=Object.keys(labels).filter(key=>key!=="rate" && measured(rows,key).length);
            let text=rows.length===1 ? clip(caption(leader))+" · "+counts([leader],fields)+"." :
                "Across "+rows.length+" "+unit(rows.length)+", I found "+counts(rows,fields)+". "+
                "“"+clip(caption(leader))+"” leads with "+format(leader.views,"views")+" views.";
            if (fields.some(key=>measured(rows,key).length!==rows.length)) notes.push("Totals include reported values only.");
            graph(ranked,"views");
            if (op==="suggest") {
                const signal=!daily && !publicChannel && titleSignal(rows);
                const mostComments=ranking(rows,"comments")[0];
                if (signal) {
                    text+=" Test another upload around “"+signal.term+"”. The "+signal.count+" matching videos averaged "+
                        format(signal.avg,"rate")+" interaction versus "+format(signal.other,"rate")+" across "+signal.rest+" other videos.";
                    const match=[],other=[];
                    for (const row of rows) {
                        if (row.views<100 || !Number.isFinite(value(row,"rate"))) continue;
                        const tokens=row.title.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[];
                        (tokens.includes(signal.term)?match:other).push(row);
                    }
                    charts.push(series("Average interaction rate","rate",[point(signal.term,signal.avg,match),point("Other titles",signal.other,other)]));
                } else if (daily) text+=" Check the publishing calendar for "+caption(leader)+" before attributing the peak to any video.";
                else if (mostComments && mostComments!==leader && mostComments.comments>0) {
                    text+=" For discussion, review “"+clip(mostComments.title)+"” ("+format(mostComments.comments,"comments")+
                        " comments). Compare its opening question with the view leader’s, then test one change on a similar topic.";
                    graph(ranking(rows,"comments"),"comments");
                } else text+=rows.length>1?" Review the leading title and test one variation on a similar topic. Compare both after equal time online.":
                    " One video cannot establish a pattern. Compare several uploads with similar time online.";
                notes.push("Counts alone cannot explain causes or predict results.");
            }
            return finish(text,ranked.slice(0,limit));
        }

        if (op==="latest" || op==="top" || op==="bottom" || op==="compare") {
            const byDate=op==="latest";
            const byTitle=op==="compare" && (terms.length || plan.target);
            let ordered=byDate?rows.filter(r=>r.date).sort((a,b)=>b.date.localeCompare(a.date)):
                byTitle?rows:ranking(rows,k);
            if (op==="bottom" || plan.oldest) ordered=ordered.slice().reverse();
            if (!ordered.length) return problem("No dated entries match this question. Open a file with publication dates.");
            const requested=plan.limit || (byDate?1:plan.target===-1?rows.length:op==="compare"&&plan.compare&&keys.length===1?2:5);
            const picks=ordered.slice(0,Math.min(20,requested));
            if (requested>20 && ordered.length>20) notes.push("Showing at most 20 results per chart.");
            if (byDate && plan.stats && picks.length>1) {
                for (const key of keys) graph(picks,key);
                return finish("For the "+picks.length+" "+(plan.oldest?"earliest":"latest")+" "+unit(picks.length)+", "+
                    keys.map(key=>plan.stats+" "+metric(key)+" = "+format(aggregate(picks,key,plan.stats),key)).join(" · ")+".",picks);
            }
            const first=picks[0];
            const prefix=byDate?(plan.oldest?"Earliest":"Latest")+" · "+prettyDate(first.date):
                byTitle?"First match":(op==="bottom"?"Lowest ":"Highest ")+metric(k);
            let text=prefix+" · “"+clip(caption(first))+"” — "+keys.map(key=>format(value(first,key),key)+" "+metric(key)).join(" · ")+".";
            if (picks.length>2 && byTitle) {
                const lead=ranking(picks,k)[0];
                if (lead) text="Of these "+picks.length+" "+unit(picks.length)+", “"+clip(caption(lead))+"” leads with "+format(value(lead,k),k)+" "+metric(k)+".";
            } else if (picks.length>1 && (plan.compare || picks.length===2)) {
                const second=picks[1];
                const a=value(first,k), b=value(second,k);
                text+=" “"+clip(caption(second))+"” has "+format(b,k)+" "+metric(k)+".";
                if (Number.isFinite(a)&&Number.isFinite(b))
                    text+=a===b?" They are tied.":" The gap is "+format(Math.abs(a-b),"gap")+(k==="rate"?" percentage points":" "+metric(k))+".";
            }
            for (const key of keys) graph(picks,key,(byDate?"Publication order":byTitle?"Comparison":op==="bottom"?"Lowest first":"Highest first")+" · "+metric(key));
            if (!byDate && !byTitle && ordered.length>picks.length)
                notes.push("Showing "+picks.length+" of "+ordered.length+" measured "+unit(ordered.length)+".");
            return finish(text,picks);
        }
        const stat=op==="median"?"Median":op==="average"?"Average":"Total";
        const answers=[];
        for (const key of keys) {
            const n=aggregate(rows,key,op);
            const title=key==="rate" && stat==="Total"?"Overall interaction rate":stat+" "+metric(key);
            answers.push(title+" · "+format(n,key));
            const ranked=ranking(rows,key);
            graph(ranked,key,labels[key]+(ranked.length>limit?" · top "+limit:""));
        }
        if (plan.chart && plan.line && rows.length>1) notes.push("The bars compare rows by value.");
        const scope=rows.length===1?clip(caption(rows[0])):rows.length+" "+unit(rows.length);
        return finish(scope+" — "+answers.join(" / ")+".",rows);
    }
    return {answer,format,similar};
})(typeof module!=="undefined"?require("./creator-data.js"):CreatorData,
   typeof module!=="undefined"?require("./ask-language.js"):AskLanguage);
if (typeof module!=="undefined") module.exports=AskAnalysis;
