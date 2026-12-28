"use strict";

// Build the entire document from one immutable selection, even if the user
// changes filters while the PDF library or a non-Latin font is loading.
const PulseReport=(()=>{
    async function create(s,url) {
        const lib=await ChannelReport.library(url);
        const pdf=await lib.PDFDocument.create();
        pdf.setTitle("TrendPulse · YouTube "+(s.region||"India")+" performance");
        const fonts=[lib.StandardFonts.Helvetica,lib.StandardFonts.HelveticaBold];
        const [regular,bold]=await Promise.all(fonts.map(f=>pdf.embedFont(f)));
        const {page,images}=ChannelReport.writer(pdf,lib,regular,bold,()=>document.createElement("canvas"));
        const {box,line,text,video}=page(pdf.addPage([700,900]));
        const ink="#1C2340", muted="#53607C", purple="#6241BF", green="#117C70", pale="#F2F4FB", white="#FFFFFF";
        box(0,0,700,93,ink);
        box(0,0,6,93,"#AC94FF");
        text("TRENDPULSE   /   YOUTUBE "+(s.region||"India").toUpperCase(),30,29,10,"#9BF1DC",true);
        text(s.updated,670,29,10,white,false,300,true);
        text("Performance dashboard",30,68,26,white,true);
        text("Selected measure   /   "+s.metric,670,66,11,"#DED6FF",true,285,true);
        text(s.filters.length?"Filters    "+s.filters.join("   /   "):"All videos in the overview",30,115,10,muted,false,640,false,2);
        s.stats.forEach(([label,value],i)=>{
            const x=30+i*129;
            box(x,146,124,63,pale);
            if (s.metric===label) box(x,146,124,3,purple);
            text(label,x+9,168,9,muted,true,106);
            text(value,x+9,192,value.length>12?11:14,ink,true,106);
        });
        text(s.metric+" by publish date",30,239,13,ink,true,306);
        text("Leading channels",368,239,13,ink,true);
        const metric=n=>show(n,s.key,true);
        const max=Math.max(...s.timeline.map(t=>t.value||0),0);
        if (s.timeline.some(t=>t.value!=null)) {
            const stride=260/s.timeline.length;
            for(let i=0;i<=3;i++){
                const y=374-36*i;
                line(73,y,333,y);
                if (max || i===0) text(metric(max*i/3),68,y+3,8,muted,false,41,true);
            }
            s.timeline.forEach((t,i)=>{
                const height=max?108*t.value/max:0, width=Math.min(31,stride*0.61);
                if(height) box(73+stride*(i+.5)-width/2,374-height,width,height,purple);
            });
            text(s.timeline[0].start,73,393,9,muted);
            if(s.timeline.length>1) text(s.timeline.at(-1).end,333,393,9,muted,false,90,true);
        } else text("No dated values available.",30,276,10,muted);
        s.channels.forEach((c,i)=>{
            const y=264+24*i;
            text(c.name,368,y,9,ink,false,123);
            box(499,y-7,113,8,pale);
            if(c.value>0) box(499,y-7,113*c.value/s.channels[0].value,8,green);
            text(metric(c.value),670,y,9,ink,true,54,true);
        });
        if(!s.channels.length) text("No channel values available.",368,276,10,muted);
        box(30,415,640,89,"#F2EFFF");
        text("Key findings",43,436,12,purple,true);
        s.insights.forEach((t,i)=>text(t,43,454+24*i,10,ink,false,609,false,2));
        text("Top videos by "+(s.key==="videos"?"views":s.metric.toLowerCase()),30,536,13,ink,true);
        box(30,548,640,25,ink);
        const columns=[["Title",39,214],["Channel",260,103],["Published",434,67],["Views",521,83],["Likes",595,70],["Comments",662,63]];
        columns.forEach(([name,x,w],i)=>text(name,x,564,9,white,true,w,i>=2));
        s.videos.forEach((row,i)=>{
            const y=591+i*30;
            const values=[row.title,row.channel_name,dateOf(row)||"Undated",show(row.views),show(row.likes),show(row.comments_count)];
            const linked=video(row,39,y,214);
            if (linked) text("YouTube",39,y,9,"#5532AA",true,46);
            columns.forEach(([,x,w],j)=>{
                const indent=j===0 && linked?46:0;
                text(values[j],x+indent,y,9,ink,j===0,w-indent,j>=2);
            });
            line(30,y+11,670,y+11);
        });
        text("Metrics are recorded totals grouped by publish date (IST). Interaction rate is (likes + comments) / views.",30,845,9,muted,false,640);
        text(s.coverage?"Charts · "+s.coverage+". Counts are global.":"Use the CSV for the complete filtered video list.",30,861,9,muted);
        text("TrendPulse AI Pro    /    1",670,875,9,purple,true,180,true);
        await Promise.all(images);
        return pdf.save();
    }
    return {create};
})();
