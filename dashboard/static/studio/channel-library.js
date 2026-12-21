"use strict";

// Fictional, repeatable examples for trying the same charts and tools as a real comparison.
const ChannelLibrary = (()=>{
    const key="trendpulse.groups.v1";
    function demo() {
        const places=["Jaipur","Kochi","Mumbai","Udaipur","Goa","Shimla","Delhi","Pune","Agra","Varanasi","Mysuru","Hyderabad"];
        const channels=[
            ["Weekend Routes",["A weekend in ","Hidden places in ","Two days in "],
                [88400,42200,66900,71200,97300,55200,49300,31500,63300,62800,52200,40300],3.8,0.25],
            ["Street Plate",["The best breakfast in ","Street food in ","What to eat in "],
                [45200,58100,75400,36200,39800,31900,58400,47200,29500,62700,34200,54200],6.5,0.48],
            ["Rail Diaries",["Night train to ","A local guide to ","By train to "],
                [39000,25900,98200,23200,62400,46700,31500,29800,39300,51800,25100,35200],4.6,0.95]
        ];
        return channels.map(([name,titles,views,likes,comments],c)=>({
            name,rows:places.map((place,i)=>({
                title:titles[i%3]+place,
                date:new Date(Date.UTC(2026, 3, 28-i*4-c)).toISOString().slice(0,10),
                views:views[i],likes:Math.round(views[i]*(likes+(i%4)*0.37)/100),
                comments:Math.round(views[i]*(comments+(i%3)*0.08)/100)
            }))
        }));
    }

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
    return {demo,key,group,read,same};
})();
if(typeof module!=="undefined") module.exports=ChannelLibrary;
