"use strict";

// Every page supplies its live selection. No chat transcript or dataset is persisted.
window.TrendChat=(()=>{
    const get=id=>document.getElementById("ask-"+id);
    const container=document.getElementById("ask");
    const input=get("input"), log=get("log"), tips=get("tips"), toggle=get("toggle"), goal=get("goal");
    const node=(tag,text="",cls="")=>{
        const el=document.createElement(tag);
        el.textContent=text;
        if (cls) el.className=cls;
        return el;
    };
    let current, previous, signature, pending;
    const truncate=(s,n=64)=>s.length<=n?s:s.slice(0,n-1)+"…";
    function suggestions(followUp=false) {
        const {rows,daily,overview,publicChannel}=current;
        const metric=CreatorData.labels[current.metric].toLowerCase();
        const has=key=>rows.some(r=>Number.isFinite(CreatorData.value(r,key)));
        const other=["comments","likes","hours","impressions","views"].find(key=>has(key) && key!==previous?.plan?.keys[0]);
        const second=other?CreatorData.labels[other].toLowerCase():"views";
        const top="Top 3 by "+metric;
        const dates=rows.some(r=>r.date && r.date!==rows[0]?.date);
        const series=dates?"Show views by date":"Summarize the selection";
        const discover=daily?"Plot daily views":overview?"Count videos by channel":
            publicChannel && Number.isFinite(publicChannel.subscribers)?"How many subscribers?":"Which topics recur?";
        const interaction=has("rate")?"Highest interaction rate":has("hours")?"Top 3 by watch time":"Average views";
        const comparison=has("likes")?"Compare views and likes":"Compare top 2 by views";
        goal.disabled=rows.length<2;
        let prompts={
            explore:[top,discover,daily?interaction:overview?"Which topics recur?":dates?"Latest upload":"What should I watch?"],
            compare:[comparison,interaction,dates?"Compare average views by weekday":"Median views"],
            research:[daily?"Median daily views":"Which topics recur?",series,
                dates && !daily?"How often are videos posted?":"Average "+metric,
                ...(publicChannel?["Channel profile"]:[])],
            plan:["What should I test next?",interaction,dates?"Compare views by weekday":top]
        }[goal.value];
        if (!rows.length) prompts=[];
        else if (rows.length===1) {
            prompts=["Summarize this selection",...(rows[0].history?.length>1?["Show views over time"]:[]),
                ...(publicChannel?["How many subscribers?"]:has("rate")?["Interaction rate"]:[]),
                ...(!daily && rows[0].date?["When was it published?"]:[])];
        } else if (followUp && previous?.targets?.length) {
            prompts=[previous.targets.length>1?"Compare their "+second:"Show its "+second,
                daily?"Average views":"Show similar videos",series];
        }
        if (current.channels) {
            goal.disabled=false;
            prompts=ChannelData.tips(current,goal.value);
        }
        if (current.earnings?.count || current.mode==="csv" && current.channels?.some(c=>c.rows.some(r=>Number.isFinite(r.revenue)||Number.isFinite(r.rpm))))
            prompts.push("Show earnings");
        tips.replaceChildren(...[...new Set(prompts)].map(q=>{
            const btn=node("button",q);
            btn.type="button";
            btn.onclick=()=>send(q);
            return btn;
        }));
    }
    function clear() {
        pending?.abort();
        log.replaceChildren();
        FieldErrors.set(input);
        input.value="";
        previous=null;
        get("clear").hidden=true;
        suggestions();
    }
    function update(ctx) {
        const id=JSON.stringify([ctx.name,...ctx.filters]);
        const changed=current?.source!==ctx.source || current?.focus!==ctx.focus || id!==signature ||
            (ctx.channels && ctx.channels!==current?.channels);
        current=ctx;
        signature=id;
        const {name,rows,daily,focus,dataset}=ctx;
        const scope=ctx.channels?name+" · "+dataset:[name||"No channel",rows.length+" "+(daily?(rows.length===1?"day":"days"):(rows.length===1?"video":"videos")),
            focus?focus.title:ctx.overview?null:dataset].filter(Boolean).join(" · ");
        get("scope").textContent=scope;
        get("scope").title=scope;
        get("all").hidden=!focus;
        get("all").textContent=daily?"All days ×":"All videos ×";
        input.disabled=get("send").disabled=ctx.channels?!ctx.channels.length:!rows.length;
        input.placeholder=ctx.channels?(ctx.channels.length===1?"Ask about the current selection…":
            "Compare all channels or ask about "+ctx.channels.slice(0,2).map(c=>c.letter).join(" vs ")+"…"):!rows.length?"No matching data. Reset the filters to chat.":
            daily?"Ask about a daily trend or compare periods…":"Ask about views, titles or engagement…";
        if (changed) clear();
        else suggestions();
        container.hidden=false;
    }
    function focusRow(row,key) {
        current.focusRow(row,key);
        input.focus({preventScroll:true});
        container.scrollIntoView({block:"nearest"});
    }
    get("all").onclick=()=>focusRow(null);
    function bars({points,key},target) {
        const max=Math.max(0,...points.map(p=>p.amount)), min=Math.min(0,...points.map(p=>p.amount));
        const span=max-min||1;
        const zero=-100*min/span;
        for (const p of points) {
            const item=node("div","","ask-bar");
            const label=node(p.url?"a":"span",truncate(p.label,82)+(p.url?" ↗":""),"ask-name");
            if (p.url) {
                label.href=p.url;
                label.target="_blank";
                label.rel="noopener noreferrer";
            }
            label.title=p.label;
            const cross=p.letter ? current.selectPoint : (p.rows?.length || p.row) && current.filterPoint;
            const interactive=cross || (p.row && current.rows.length>1);
            const track=node(interactive?"button":"div","","ask-track");
            if (interactive) {
                track.type="button";
                track.title=(cross?"Filter the dashboard by ":"Focus on ")+p.label;
                track.setAttribute("aria-label",track.title);
                track.onclick=()=>cross?cross(p,key):focusRow(p.row,key);
            }
            const fill=node("i");
            if (p.color) fill.style.background=p.color;
            fill.style.left=Math.min(zero,100*(p.amount-min)/span)+"%";
            fill.style.width=100*Math.abs(p.amount)/span+"%";
            if (p.amount<0) fill.className="ask-negative";
            track.append(fill);
            const watch=VideoLinks.link(p.row,true);
            if (watch) {
                const title=node("div","","yt-pair");
                title.append(label,watch);
                item.append(title);
            } else item.append(label);
            item.append(node("b",p.display||AskAnalysis.format(p.amount,key)),track);
            if (p.date && !current.daily) item.append(node("small",p.date));
            target.append(item);
        }
    }
    function line({points,key},target) {
        const svg=name=>document.createElementNS("http://www.w3.org/2000/svg",name);
        const plot=node("div","","ask-plot");
        const path=svg("polyline"), graph=svg("svg");
        graph.setAttribute("viewBox","0 0 600 100");
        graph.setAttribute("preserveAspectRatio","none");
        graph.setAttribute("aria-hidden","true");
        const max=Math.max(...points.map(p=>p.amount)),min=Math.min(...points.map(p=>p.amount));
        const coords=points.map(({amount},i)=>[100*i/(points.length-1),max===min?50:96-92*(amount-min)/(max-min)]);
        path.setAttribute("points",coords.map(([x,y])=>x*6+","+y).join(" "));
        graph.append(path);
        plot.append(graph);
        const scale=node("div","","ask-scale");
        scale.append(node("span","High · "+AskAnalysis.format(max,key)),node("span","Low · "+AskAnalysis.format(min,key)));
        const info=node("div","","ask-reading");
        const dots=points.map((p,i)=>{
            const dot=node("button");
            dot.type="button";
            dot.style.left=coords[i][0]+"%";
            dot.style.top=coords[i][1]+"%";
            dot.title=p.label+" · "+AskAnalysis.format(p.amount,key);
            dot.setAttribute("aria-label",dot.title);
            dot.onfocus=()=>select(i);
            const cross=p.letter ? current.selectPoint : (p.rows?.length || p.row) && current.filterPoint;
            dot.onclick=cross?()=>cross(p,key):dot.onfocus;
            dot.onkeydown=e=>{
                if (["ArrowLeft","ArrowRight"].includes(e.key)) {
                    e.preventDefault();
                    dots[i+(e.key==="ArrowRight"?1:-1)]?.focus();
                }
            };
            plot.append(dot);
            return dot;
        });
        function select(i) {
            info.textContent=dots[i].title;
            VideoLinks.append(info,points[i].row,true);
            dots.forEach((d,j)=>{d.tabIndex=i===j?0:-1;d.setAttribute("aria-pressed",String(i===j));});
        }
        select(points.length-1);
        const axis=node("div","","ask-axis");
        axis.append(node("span",points[0].label),node("span",points.at(-1).label));
        target.append(scale,plot,axis,info);
        const table=node("details");
        table.append(node("summary","Show all plotted values"));
        dots.forEach((dot,i)=>{
            const row=node("div",dot.title);
            VideoLinks.append(row,points[i].row,true);
            table.append(row);
        });
        target.append(table);
    }

    function send(question) {
        question=question.trim();
        if (!question || input.disabled) return;
        pending?.abort();
        const turn=node("div","","ask-turn");
        turn.append(node("div",question,"ask-question"));
        const earnings=typeof Earnings!=="undefined" && Earnings.reply(current,question,current.channels?ChannelData.resolve:null);
        const result=earnings || (current.channels?ChannelData.answer(current,question,previous):AskAnalysis.answer(current,question,previous));
        if (!result.error) previous=earnings?null:result;
        const answer=node("div","","ask-reply");
        answer.append(node("b","TrendPulse · "+current.name),node("p",result.text));
        const plots=node("div","","ask-charts");
        for (const chart of result.charts) {
            const figure=node("figure");
            figure.append(node("figcaption",chart.title));
            if (chart.type==="line") line(chart,figure);
            else bars(chart,figure);
            plots.append(figure);
        }
        if (plots.childElementCount) answer.append(plots);
        if ((current.selectPoint || current.filterPoint) && result.charts.some(c=>c.points.some(p=>p.letter || p.row || p.rows?.length)))
            answer.append(node("small","Select a bar or point to filter the dashboard and start a new chat for that selection. "));
        if (!current.filterPoint && current.rows.length>1 && result.charts.some(c=>c.points.some(p=>p.row)))
            answer.append(node("small","Select a bar to start a new conversation about that "+(current.daily?"day":"video")+". "));
        if (result.note) answer.append(node("small",result.note));
        if (result.clarify && window.LanguageModel) offerParaphrase(question,answer);
        turn.append(answer);
        log.append(turn);
        if (log.children.length>12) log.firstElementChild.remove();
        FieldErrors.set(input);
        input.value="";
        get("clear").hidden=false;
        suggestions(!result.error);
        input.focus({preventScroll:true});
        log.scrollTop=turn.offsetTop;
        if (input.getBoundingClientRect().bottom>window.innerHeight)
            get("form").scrollIntoView({block:"nearest"});
    }
    async function offerParaphrase(question,answer) {
        const controller=pending=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),6500);
        try {
            const rewrite=await AskModel.paraphrase(question,window.LanguageModel,controller.signal);
            if (!rewrite || controller.signal.aborted || !answer.isConnected) return;
            const action=node("button","Try “"+rewrite+"”");
            action.type="button";
            action.onclick=()=>send(rewrite);
            answer.append(node("small","Your device suggests "),action);
        } finally {
            clearTimeout(timeout);
        }
    }
    goal.onchange=()=>suggestions();
    get("form").onsubmit=e=>{e.preventDefault();send(input.value);};
    get("clear").onclick=()=>{clear();input.focus();};
    toggle.onclick=()=>{
        const opening=get("body").hidden;
        get("body").hidden=!opening;
        get("clear").hidden=!opening || !log.childElementCount;
        toggle.setAttribute("aria-expanded",String(opening));
        toggle.textContent=opening?"Minimize":"Ask AI ↗";
        if (opening) input.focus({preventScroll:true});
    };
    container.onkeydown=e=>{
        if (e.key==="Escape" && !get("body").hidden) {toggle.click();toggle.focus();}
    };
    return {update};
})();
