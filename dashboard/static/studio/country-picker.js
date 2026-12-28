"use strict";
const CountryPicker=(()=>{
    const aliases={
        IN:["Bharat","Hindustan","भारत"],US:["USA","America","United States of America"],
        GB:["UK","United Kingdom","Britain","Great Britain","England","Scotland","Wales"],
        AE:["UAE","Dubai","Abu Dhabi"],KR:["Korea","Republic of Korea"],SA:["KSA"],
        CI:["Ivory Coast"],CZ:["Czech Republic"],NL:["Holland"],TR:["Türkiye"],
        TW:["Taiwan"],NZ:["New Zealand"],DE:["Deutschland"],ES:["España"],BR:["Brasil"],
        MM:["Burma"],VN:["Viet Nam"],RU:["Russian Federation"],ZA:["RSA"],
        international:["world","global","international"]
    };
    const clean=text=>text.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g,"")
        .replace(/[^\p{L}\p{M}\p{N}]/gu,"");
    function near(q,term) {
        if (q.length<4 || q.length>term.length+1) return false;
        let i=0;
        while (i<q.length && q[i]===term[i]) i++;
        return term.startsWith(q.slice(i+1),i+1) || term.startsWith(q.slice(i+1),i) ||
            term.startsWith(q.slice(i),i+1) ||
            (term[i]===q[i+1] && term[i+1]===q[i] && term.startsWith(q.slice(i+2),i+2));
    }
    function rank(items,query) {
        const q=clean(query);
        if (!q) return items;
        return items.map(item=>{
            const name=clean(item.name),code=item.code.toLowerCase();
            const names=[name,...(aliases[item.code]||[]).map(clean)];
            const score=code===q || names.includes(q)?0:name.startsWith(q)?1:
                names.some(n=>n.startsWith(q))?2:name.includes(q)?3:near(q,name)?4:10;
            return {item,score};
        }).filter(x=>x.score<10).sort((a,b)=>a.score-b.score).map(x=>x.item);
    }
    function mount(select,index) {
        const outer=document.createElement("div"), input=document.createElement("input");
        const list=document.createElement("div"), menuId="region-list-"+index;
        outer.className="country-picker";
        select.before(outer);
        outer.append(select,input,list);
        const items=Array.from(select.options,o=>({code:o.value,name:o.textContent}));
        select.classList.add("country-native");
        input.className="country-search";
        input.id="region-search-"+index;
        input.type="search";
        input.autocomplete="off";
        input.spellcheck=false;
        input.placeholder="Search countries";
        input.maxLength=80;
        input.setAttribute("role","combobox");
        input.setAttribute("aria-label",select.getAttribute("aria-label")||"Default chart");
        input.setAttribute("aria-expanded","false");
        input.setAttribute("aria-autocomplete","list");
        input.setAttribute("aria-controls",menuId);
        if (select.labels?.length) for (const label of Array.from(select.labels)) label.htmlFor=input.id;
        list.className="country-list";
        list.id=menuId;
        list.setAttribute("role","listbox");
        list.hidden=true;
        let shown=[], active=-1;
        function close() {
            input.value=select.selectedOptions[0]?.textContent||"";
            if (select.id==="explore-market" && !select.value) input.value="";
            input.setAttribute("aria-expanded","false");
            input.removeAttribute("aria-activedescendant");
            list.hidden=true;
        }
        function choose(i) {
            const choice=shown[i];
            if (!choice) return;
            const changed=select.value!==choice.code;
            select.value=choice.code;
            close();
            input.blur();
            if (changed) select.dispatchEvent(new Event("change",{bubbles:true}));
        }
        function highlight(i) {
            if (!shown.length) {input.removeAttribute("aria-activedescendant");return;}
            list.children[active]?.setAttribute("aria-selected","false");
            active=Math.min(shown.length-1,Math.max(0,i));
            const option=list.children[active];
            option.setAttribute("aria-selected","true");
            input.setAttribute("aria-activedescendant",option.id);
            if (option.offsetTop<list.scrollTop) list.scrollTop=option.offsetTop;
            else if (option.offsetTop+option.offsetHeight>list.scrollTop+list.clientHeight)
                list.scrollTop=option.offsetTop+option.offsetHeight-list.clientHeight;
        }
        function show(q) {
            shown=rank(items,q);
            active=-1;
            list.replaceChildren();
            if (!shown.length) {
                const message=document.createElement("div");
                message.textContent="No matching country";
                message.setAttribute("role","status");
                list.append(message);
            }
            shown.forEach((item,i)=>{
                const entry=document.createElement("div");
                entry.id=menuId+"-"+i;
                entry.setAttribute("role","option");
                entry.setAttribute("aria-selected","false");
                entry.textContent=item.name;
                if (item.code.length===2) {
                    const code=document.createElement("small");
                    code.textContent=item.code;
                    entry.append(code);
                }
                entry.onclick=()=>choose(i);
                list.append(entry);
            });
            const box=input.getBoundingClientRect();
            outer.classList.toggle("above",box.bottom>innerHeight-220 && box.top>240);
            list.hidden=false;
            list.scrollTop=0;
            input.setAttribute("aria-expanded","true");
            highlight(0);
        }
        input.onfocus=()=>{input.select();show("");};
        input.onclick=()=>{if (list.hidden || input.value===select.selectedOptions[0]?.textContent) {input.select();show("");}};
        input.oninput=()=>show(input.value);
        input.onblur=close;
        list.onmousedown=e=>e.preventDefault();
        input.onkeydown=e=>{
            if (e.key==="Escape") {e.preventDefault();close();input.select();}
            if (e.key==="Enter") {
                e.preventDefault();
                if (!list.hidden) choose(active);
                else show("");
            }
            if (["ArrowDown","ArrowUp"].includes(e.key)) {
                e.preventDefault();
                if (list.hidden) show("");
                else highlight(active+(e.key==="ArrowDown"?1:-1));
            }
        };
        select.addEventListener("change",close);
        select.addEventListener("country-sync",close);
        if (select.id==="explore-market") select.addEventListener("change",()=>{
            if (select.value) location.assign("/?market="+encodeURIComponent(select.value)+"#trends");
        });
        close();
    }
    function init() {
        const directory=document.querySelector("#market,.country-browser select");
        if (directory) for (const filter of document.querySelectorAll(".cp-origin")) {
            for (const item of directory.options) {
                if (item.value.length===2 && item.value!=="IN") filter.add(new Option(item.textContent,item.value));
            }
        }
        document.querySelectorAll("#market,#my-country,#explore-market,.country-browser select,#id_home_market,.cp-origin").forEach(mount);
    }
    return {init,rank};
})();
if (typeof module!=="undefined") module.exports=CountryPicker;
else CountryPicker.init();
