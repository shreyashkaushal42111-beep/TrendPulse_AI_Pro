"use strict";

// Only generate canonical YouTube links from an exact video ID, including in local CSV reports.
const VideoLinks=(()=>{
    const valid=id=>typeof id==="string" && /^[\w-]{11}$/.test(id);
    function videoId(value) {
        if (typeof value!=="string") return "";
        const raw=value.trim();
        if (valid(raw)) return raw;
        if (!/^https?:\/\//i.test(raw) || /[\\\s]/.test(raw)) return "";
        try {
            const u=new URL(raw);
            if (u.port || u.username || u.password) return "";
            if (u.hostname==="youtu.be") return /^\/([\w-]{11})\/?$/.exec(u.pathname)?.[1]||"";
            if (!["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"].includes(u.hostname)) return "";
            if (u.pathname==="/watch") {
                const ids=u.searchParams.getAll("v");
                return ids.length===1 && valid(ids[0])?ids[0]:"";
            }
            return /^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/.exec(u.pathname)?.[1]||"";
        } catch {return "";}
    }
    function watch(row) {
        const id=videoId(row?.video_id)||videoId(row?.url);
        return id?"https://www.youtube.com/watch?v="+id:"";
    }
    function link(row,compact=false) {
        const href=watch(row);
        if (!href) return null;
        const anchor=document.createElement("a");
        anchor.href=href;
        anchor.target="_blank";
        anchor.rel="noopener noreferrer";
        anchor.className="yt-watch"+(compact?" yt-icon":"");
        anchor.title="Watch on YouTube"+(row.title?" · "+row.title:"");
        anchor.setAttribute("aria-label",anchor.title+" (opens in a new tab)");
        if (!compact) anchor.textContent="YouTube ↗";
        return anchor;
    }
    function append(target,row,compact=false) {
        const anchor=link(row,compact);
        if (anchor) target.append(anchor);
    }
    function beside(button,row) {
        const anchor=link(row,true);
        if (!anchor) return button;
        const wrap=document.createElement("div");
        wrap.className="yt-pair";
        wrap.append(button,anchor);
        return wrap;
    }
    return {videoId,watch,link,append,beside};
})();
if (typeof module!=="undefined") module.exports=VideoLinks;
