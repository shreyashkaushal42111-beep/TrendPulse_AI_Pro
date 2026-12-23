"use strict";

const ChannelLibrary = (()=>{
    const key="trendpulse.groups.v1";
    function valid(group) {
        return ["public","archive"].includes(group?.mode) &&
            Array.isArray(group.members) && group.members.length>=2 && group.members.length<=5 &&
            new Set(group.members.map(m=>m?.ref)).size===group.members.length &&
            group.members.every(m=>typeof m?.name==="string" && m.name.length>0 && m.name.length<=300 &&
                (group.mode==="archive" ? m.name===m.ref :
                    typeof m.ref==="string" && /^https:\/\/www\.youtube\.com\/channel\/UC[\w-]{22}$/.test(m.ref)));
    }
    function group(mode,channels) {
        if (!["archive","public"].includes(mode)) return null;
        const result={mode,members:channels.map(c=>({name:c.name,ref:mode==="public"?c.publicChannel?.url:c.name}))};
        return valid(result)?result:null;
    }
    function read(raw) {
        try {
            const data=JSON.parse(raw);
            return Array.isArray(data)?data.filter(valid).slice(0,8):[];
        } catch {return [];}
    }
    function same(a,b) {
        return a?.mode===b?.mode && a.members.length===b.members.length &&
            a.members.every((m,i)=>m.ref===b.members[i].ref);
    }
    return {key,group,read,same};
})();
if(typeof module!=="undefined") module.exports=ChannelLibrary;
