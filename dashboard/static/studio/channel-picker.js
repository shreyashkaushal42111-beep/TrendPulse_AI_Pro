"use strict";

const ChannelPicker=(()=>{
    const clean=s=>s.normalize("NFC").trim().replace(/\s+/g," ");
    const compact=s=>s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu,"");
    const isHandle=s=>/^@[\p{L}\p{M}\p{N}._·-]{1,64}$/u.test(s);
    const isDirect=s=>isHandle(s)||/^UC[\w-]{22}$/.test(s)||/^(?:https?:\/\/|(?:www\.|m\.)?youtube\.com\/)\S+$/i.test(s);
    // A space inside a channel name must never turn it into several lookups.
    function directList(value,multiple=false) {
        const raw=clean(value);
        if (!raw) return [];
        if (multiple) {
            const parts=raw.split(/[,;\s]+/).filter(Boolean);
            if (parts.length>1 && (parts.every(isDirect) ||
                (/[,;]/.test(raw) && parts.every(p=>isDirect(p)||isHandle("@"+p)) &&
                 raw.split(/[,;]/).every(p=>!/\s/.test(p.trim()))))) return parts;
        }
        return isDirect(raw)?[raw]:null;
    }

    // Allow one mistyped, missing or extra letter in a recorded name's prefix.
    function near(q,name) {
        if (q.length<4 || name.length<q.length-1) return false;
        let i=0;
        while (i<q.length && q[i]===name[i]) i++;
        return name.startsWith(q.slice(i+1),i+1) || name.startsWith(q.slice(i+1),i) ||
            name.startsWith(q.slice(i),i+1) ||
            (q[i]===name[i+1] && q[i+1]===name[i] && name.startsWith(q.slice(i+2),i+2));
    }
    function match(name,query) {
        const key=compact(query), candidate=compact(name);
        if (!key) return 0;
        if (key===candidate) return 4;
        if (candidate.startsWith(key)) return 3;
        if (candidate.includes(key)) return 2;
        return near(key,candidate)?1:0;
    }
    const node=(tag,text="",cls="")=>{
        const n=document.createElement(tag);
        n.textContent=text;
        if (cls) n.className=cls;
        return n;
    };
    const button=(text,cls,action)=>{
        const el=node("button",text,cls);
        el.type="button";el.onclick=action;
        return el;
    };
    const count=n=>n.toLocaleString("en-US");
    const channelURL=id=>"https://www.youtube.com/channel/"+encodeURIComponent(id);
    function facts(c) {
        const items=[];
        if (Number.isFinite(c.subscribers)) items.push(count(c.subscribers)+" subscribers");
        if (Number.isFinite(c.videos)) items.push(count(c.videos)+" videos");
        if (c.country) items.push(c.country);
        if (c.created) items.push("Joined "+c.created.slice(0,4));
        return items.join(" · ");
    }
    // Keep search responsive. Only request videos for rows in the scroll window.
    function videoPreviews(form,panel,list) {
        const cache=new Map(),pending=new Map(),waiting=new Map();
        let timer,flight;
        const observer=typeof IntersectionObserver==="undefined"?null:new IntersectionObserver(entries=>{
            for (const {target,isIntersecting} of entries) {
                if (!waiting.has(target)) continue;
                if (isIntersecting) pending.set(target,waiting.get(target));
                else pending.delete(target);
            }
            schedule();
        },{root:list});
        function schedule() {
            if (!flight && pending.size) {
                clearTimeout(timer);
                timer=setTimeout(fetchVisible,110);
            }
        }
        function reset() {
            observer?.disconnect();
            clearTimeout(timer);
            flight?.abort();
            flight=null;
            pending.clear();
            waiting.clear();
        }
        function display(strip,rows) {
            strip.replaceChildren();
            strip.removeAttribute("aria-busy");
            if (!rows?.length) {
                strip.append(node("span",rows?"No recent public videos":"Previews unavailable","cp-empty"));
                return;
            }
            for (const video of rows) {
                const tile=node("span","","cp-tile"),frame=node("span","","cp-frame");
                const img=node("img"),date=video.published.slice(0,10);
                img.alt="";
                img.referrerPolicy="no-referrer";
                img.decoding="async";
                img.onerror=()=>{frame.textContent=date;};
                img.src=video.thumbnail;
                frame.append(img);
                tile.title=video.title+" · "+date;
                const choose=button("","cp-pick-video",()=>strip.parentElement.querySelector(".cp-option").click());
                choose.disabled=strip.parentElement.querySelector(".cp-option").disabled;
                choose.setAttribute("aria-label","Select channel for "+video.title);
                choose.append(frame,node("span",video.title,"cp-caption"));
                tile.append(choose);
                VideoLinks.append(tile,video,true);
                strip.append(tile);
            }
        }
        async function fetchVisible() {
            if (flight || !pending.size) return;
            const batch=Array.from(pending).slice(0,4);
            const body=new FormData();
            body.set("csrfmiddlewaretoken",form.elements.csrfmiddlewaretoken.value);
            for (const [strip,c] of batch) {
                pending.delete(strip);
                waiting.delete(strip);
                observer?.unobserve(strip);
                body.append("ref",c.previewRef);
            }
            const controller=new AbortController();
            flight=controller;
            const timeout=setTimeout(()=>controller.abort(),16000);
            let items={};
            try {
                const response=await fetch(panel.dataset.previews,{method:"POST",body,mode:"same-origin",signal:controller.signal});
                if (response.ok) items=(await response.json()).items||{};
            } catch {
                // Thumbnail errors never prevent selection or keyboard navigation.
            } finally {clearTimeout(timeout);}
            if (flight!==controller) return;
            flight=null;
            for (const [strip,c] of batch) {
                const rows=items[c.id];
                if (Array.isArray(rows)) {
                    if (cache.size>=80) cache.delete(cache.keys().next().value);
                    cache.set(c.id,{rows,until:Date.now()+(rows.length?600000:90000)});
                }
                display(strip,rows);
            }
            schedule();
        }
        function attach(option,c) {
            if (!c.previewRef || c.videos===0) return;
            const strip=node("span","","cp-previews");
            strip.setAttribute("aria-label","Latest public videos");
            option.after(strip);
            const saved=cache.get(c.id);
            if (saved?.until>Date.now()) return display(strip,saved.rows);
            strip.setAttribute("aria-busy","true");
            for (let i=0;i<3;i++) {
                const tile=node("span","","cp-tile");
                tile.append(node("span","","cp-frame"),node("span","","cp-caption"));
                strip.append(tile);
            }
            if (observer) {
                waiting.set(strip,c);
                observer.observe(strip);
            } else {
                pending.set(strip,c);schedule();
            }
        }
        return {attach,reset};
    }
    function bindCountries(form,inputs,pick,alreadyAdded,valuesFor,close) {
        const browser=form.querySelector(".country-browser");
        if (!browser) return;
        const select=browser.querySelector("select"), list=browser.querySelector(".market-list");
        const status=browser.querySelector(".market-status");
        let revision=0;
        const label=browser.querySelector(".market-label");
        const name=()=>{label.textContent=select.value.length===2?" · "+select.selectedOptions[0].textContent:"";};
        name();
        async function load(chosen=false) {
            const market=select.value, current=++revision;
            name();
            browser.querySelector("a").href="/?market="+encodeURIComponent(market)+"#trends";
            status.textContent="Loading popular channels…";
            list.replaceChildren();
            try {
                const response=await fetch(browser.dataset.feed+"?market="+encodeURIComponent(market)+(chosen?"&choose=1":""),{mode:"same-origin"});
                const data=await response.json();
                if (revision!==current) return;
                if (!response.ok) {status.textContent=data.error;return;}
                const summary="Popular in "+data.coverage+". "+(data.partial?"Some charts are unavailable. ":"");
                status.textContent=summary+"Choose a channel to continue.";
                for (const channel of data.items) {
                    const row=button("","market-choice",()=>{
                        const visible=inputs.filter(input=>!input.closest("[hidden]"));
                        const target=inputs.length===1?inputs[0]:visible.find(input=>!input.value.trim());
                        if (!target) {status.textContent="Clear one of the channel fields first.";return;}
                        if (alreadyAdded(channelURL(channel.id)) || inputs.length>1 && visible.some(input=>valuesFor(input)?.includes(channel.id))) {
                            status.textContent="This channel is already selected.";
                            return;
                        }
                        status.textContent=summary+"Selected "+channel.name+".";
                        pick(target,channel,"");
                    });
                    const cover=node("img");
                    cover.alt="";
                    cover.loading="lazy";
                    cover.referrerPolicy="no-referrer";
                    cover.onerror=()=>cover.remove();
                    cover.src="https://i.ytimg.com/vi/"+channel.videos[0].id+"/mqdefault.jpg";
                    const video=channel.videos[0];
                    row.title=video.title;
                    row.append(cover,node("strong",channel.name));
                    list.append(VideoLinks.beside(row,{video_id:video.id,title:video.title}));
                }
            } catch {
                if (revision===current) status.textContent="Could not load this chart. Try another country or search by name.";
            }
        }
        browser.ontoggle=()=>{if (browser.open && !list.children.length) load();};
        select.onchange=()=>{close();load(true);};
    }
    function mount(form,inputs,{onPick,onEdit,recorded,alreadyAdded=()=>false}) {
        const panel=form.querySelector(".cp-panel"),status=panel.querySelector(".cp-status");
        const list=panel.querySelector("#cp-results"),archive=panel.querySelector(".cp-recorded");
        const other=panel.querySelector(".cp-other"),multiple=inputs.length>1;
        const selected=new Map(),cache=new Map();
        const previews=videoPreviews(form,panel,list);
        let active=null,timer=null,ticket=0,request=null,index=-1,currentQuery="",choices=[];
        function close() {
            previews.reset();
            clearTimeout(timer);
            ticket++;
            request?.abort();
            request=null;
            if (active) {
                active.removeAttribute("aria-activedescendant");
                active.setAttribute("aria-expanded","false");
            }
            active=null;
            index=-1;
            currentQuery="";
            panel.hidden=true;
            origin.hidden=true;
            origin.onchange=null;
            list.replaceChildren();
            choices=[];
        }
        function clear() {
            close();
            selected.clear();
            for (const input of inputs) {
                input.value="";
                input.removeAttribute("title");
            }
        }
        function pick(input,c,query=currentQuery) {
            if (input.disabled || form.hidden) return;
            close();
            const text=c.name+(c.handle?" · "+c.handle:"");
            input.value=text;
            input.title=text+" · "+facts(c);
            selected.set(input,{text,id:c.id,query});
            onPick(input);
        }
        function values(input) {
            const saved=selected.get(input);
            return saved && saved.text===input.value ? [saved.id] : directList(input.value,multiple);
        }
        function step(next) {
            if (!choices.length) return;
            index=(next+choices.length)%choices.length;
            choices.forEach((option,i)=>option.setAttribute("aria-selected",String(i===index)));
            const choice=choices[index];
            active.setAttribute("aria-activedescendant",choice.id);
            choice.scrollIntoView({block:"nearest"});
        }
        const origin=panel.querySelector(".cp-origin");
        bindCountries(form,inputs,pick,alreadyAdded,values,close);
        const country=document.getElementById("market") || form.querySelector(".country-browser select");
        const region=()=>country?.value || (country?.id==="market"?"IN":"");
        const queryKey=q=>"query:"+region()+":"+q.toLowerCase();
        function render(input,items,recordedName,filtering=false) {
            if (!filtering) {
                origin.value="";
                origin.hidden=!items.some(c=>c.country);
                origin.onchange=()=>render(input,items,recordedName,true);
            }
            origin.dispatchEvent(new Event("country-sync"));
            if (origin.value) items=items.filter(c=>c.country && (origin.value==="other"?c.country!=="IN":c.country===origin.value));
            previews.reset();
            list.replaceChildren();
            choices=[];
            index=-1;
            input.removeAttribute("aria-activedescendant");
            status.textContent=items.length?"YouTube · Choose a channel":
                "No YouTube channels found. Try a shorter name or a different spelling.";
            if (recordedName) status.textContent=items.length?
                "YouTube · Channels behind the recorded uploads":"No public profiles available for those uploads.";
            const local=region(),countryName=local==="IN"?"India":country?.selectedOptions[0]?.textContent||"";
            if (!recordedName && !origin.value && items.length && local.length===2) {
                items=[...items].sort((a,b)=>Number(b.country===local)-Number(a.country===local));
                status.textContent=items.some(c=>c.country===local)?countryName+" first · All results":"No local matches · Other channels";
            }
            if (origin.value) status.textContent=items.length?"By listed channel country":"No matches with this country in these results.";
            items.forEach((c,i)=>{
                const line=node("div","","cp-row");
                line.setAttribute("role","presentation");
                const option=button("","cp-option",()=>pick(input,c));
                option.id="cp-channel-"+i;
                option.setAttribute("role","option");
                option.setAttribute("aria-selected","false");
                option.tabIndex=-1;
                const icon=node("span",Array.from(c.name)[0],"cp-avatar");
                if (c.thumbnail) {
                    const img=node("img");
                    img.alt="";img.referrerPolicy="no-referrer";
                    img.onerror=()=>img.remove();
                    img.src=c.thumbnail;
                    icon.append(img);
                }
                const copy=node("span","","cp-copy"),name=node("span","","cp-name");
                name.append(node("strong",c.name),node("span",c.handle||c.id));
                if (local.length===2 && c.country===local) name.append(node("em",countryName,"cp-local"));
                copy.append(name);
                const info=facts(c);
                if (info) copy.append(node("span",info,"cp-facts"));
                if (c.description) copy.append(node("span",c.description,"cp-description"));
                option.append(icon,copy);
                option.title=c.name+" · "+(c.handle||c.id)+(c.description?"\n"+c.description:"");
                const url=channelURL(c.id);
                const duplicate=alreadyAdded(url)||inputs.some(el=>el!==input && values(el)?.includes(c.id));
                if (duplicate) {
                    option.disabled=true;
                    option.setAttribute("aria-disabled","true");
                    name.append(node("em","Already selected"));
                } else choices.push(option);
                const link=node("a","YouTube ↗","cp-link");
                link.href=url;link.target="_blank";link.rel="noopener noreferrer";
                link.setAttribute("aria-label","Open "+c.name+" "+(c.handle||c.id)+" on YouTube in a new tab");
                line.append(option,link);
                list.append(line);
                previews.attach(option,c);
            });
            list.scrollTop=0;
        }
        function more(input,q) {
            other.replaceChildren();
            if (!q.startsWith("@") && isHandle("@"+q)) {
                other.append(button("Use exact handle @"+q,"cp-small",()=>{
                    close();selected.delete(input);
                    input.value="@"+q;
                    onPick(input);
                }));
            }
            other.hidden=!other.children.length;
            archive.replaceChildren();
            const names=Array.from(compact(q)).length<2 || region().length===2 && region()!=="IN"?[]:recorded().map(c=>({...c,score:match(c.name,q)}))
                .filter(c=>c.score).sort((a,b)=>b.score-a.score).slice(0,3);
            if (names.length) {
                archive.append(node("strong","Names in the India archive"));
                for (const c of names) {
                    const group=node("span","","cp-match");
                    const findProfile=button(c.name+" →","cp-small cp-resolve",()=>{
                        clearTimeout(timer);
                        request?.abort();
                        previews.reset();
                        list.replaceChildren();
                        index=-1;
                        choices=[];
                        active.removeAttribute("aria-activedescendant");
                        archive.replaceChildren(node("strong",c.name),
                            button("All YouTube results","cp-small",()=>{
                                close();find(input);
                            }));
                        input.focus();
                        load(input,c.name,++ticket,true);
                    });
                    findProfile.title="Find the YouTube channels that published the recorded videos";
                    group.append(findProfile);
                    if (c.open) group.append(button(c.count+" recorded","cp-small cp-open",()=>{
                        close();c.open();
                    }));
                    archive.append(group);
                }
            }
            archive.hidden=!names.length;
        }
        async function load(input,q,token,fromArchive=false) {
            if (token!==ticket) return;
            const key=fromArchive?"archive:"+q:queryKey(q),saved=cache.get(key);
            if (saved?.until>Date.now()) return render(input,saved.items,fromArchive);
            status.textContent=fromArchive?"Checking uploaders on YouTube…":"Searching YouTube…";
            const body=new FormData();
            body.set("q",q);
            if (!fromArchive) body.set("market",region());
            if (fromArchive) body.set("source","recorded");
            body.set("csrfmiddlewaretoken",form.elements.csrfmiddlewaretoken.value);
            const controller=new AbortController();
            request=controller;
            const timeout=setTimeout(()=>controller.abort(),15500);
            try {
                const response=await fetch(form.dataset.search,{method:"POST",body,mode:"same-origin",signal:controller.signal});
                const data=await response.json();
                if (token!==ticket) return;
                if (!response.ok) {
                    status.textContent=data.error||"Search unavailable. Try an @handle or channel link.";
                    return;
                }
                if (cache.size>=30) cache.delete(cache.keys().next().value);
                cache.set(key,{until:Date.now()+(data.items.length?600000:90000),items:data.items});
                render(input,data.items,fromArchive);
            } catch {
                if (token===ticket) status.textContent="Search timed out or lost connection. Press Enter to retry or use an @handle.";
            } finally {
                clearTimeout(timeout);
                if (request===controller) request=null;
            }
        }
        function show(input,now=false) {
            const q=clean(input.value);
            if (active===input && currentQuery===q && (request || choices.length)) return;
            close();
            const direct=values(input);
            if (form.hidden || input.disabled || !q || (direct && (!isHandle(q) || selected.has(input)))) return;
            active=input;currentQuery=q;
            panel.hidden=false;
            input.setAttribute("aria-expanded","true");
            more(input,q);
            const size=Array.from(q.replace(/^@/,"")).length;
            if (!size || size>100) {
                status.textContent="Enter up to 100 characters of a channel name.";
                return;
            }
            if (!now && size<2) {
                status.textContent="Keep typing or press Enter to search YouTube.";
                return;
            }
            const token=ticket;
            status.textContent="Finding channels…";
            if (now || cache.get(queryKey(q))?.until>Date.now()) load(input,q,token);
            else timer=setTimeout(()=>load(input,q,token),q.startsWith("@")?650:390);
        }
        function find(input) {
            input.focus();
            show(input,true);
        }
        for (const input of inputs) {
            input.setAttribute("role","combobox");
            input.setAttribute("aria-autocomplete","list");
            input.setAttribute("aria-controls",list.id);
            input.setAttribute("aria-expanded","false");
            input.addEventListener("input",e=>{
                selected.delete(input);
                input.removeAttribute("title");
                onEdit(input);
                if (e.isComposing) close();
                else show(input);
            });
            input.addEventListener("compositionend",()=>show(input));
            input.addEventListener("focus",()=>{if (active!==input) show(input);});
            input.addEventListener("keydown",e=>{
                if (e.isComposing) return;
                if (e.key==="ArrowDown" || e.key==="ArrowUp") {
                    e.preventDefault();
                    if (active!==input || !choices.length) show(input,true);
                    else step(e.key==="ArrowDown"?index+1:index<0?choices.length-1:index-1);
                } else if (e.key==="Enter" && active===input && index>=0) {
                    e.preventDefault();choices[index].click();
                } else if (e.key==="Escape" && active===input) {
                    e.preventDefault();close();
                }
            });
        }
        panel.querySelector(".cp-close").onclick=()=>{
            const input=active;
            input?.focus();close();
        };
        document.addEventListener("pointerdown",e=>{if (!form.contains(e.target)) close();});
        document.addEventListener("focusin",e=>{if (!form.contains(e.target)) close();});
        return {values,find,clear,close,
            useSaved:(input,item)=>pick(input,{id:item.ref,name:item.name,handle:item.handle},""),
            query:input=>selected.get(input)?.query||""};
    }
    return {mount,match,directList,facts};
})();
if (typeof module!=="undefined") module.exports=ChannelPicker;
