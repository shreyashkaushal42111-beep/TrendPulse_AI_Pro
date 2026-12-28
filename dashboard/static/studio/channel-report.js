"use strict";

const ChannelReport=((data,insights,analysis)=>{
    const {value,labels}=data;
    const {format}=analysis;
    const ink="#1C2340",muted="#515E78",purple="#5532AA",mint="#067360",fog="#F3F5FB",grid="#DDE2EF";
    const palette=["#6A42C5","#007C6F","#BF560B","#1464B6","#BB356C"];
    const color=c=>palette["ABCDE".indexOf(c.letter)];
    const clean=text=>String(text).replace(/[\u0000-\u001F\u007F-\u009F\s]+/g," ").replace(/[\u2010-\u2015]/g,"-").trim();
    const stamp=date=>date.toISOString().slice(0,16).replace("T"," ")+" UTC";

    // Layout uses points from the top left. Keep numbers and Latin text searchable.
    // For other scripts let the browser shape the glyphs using its local fonts.
    function writer(pdf,lib,regular,bold,canvasFactory) {
        const links=typeof module!=="undefined"?require("./video-links.js"):VideoLinks;
        const images=[];
        const rgb=hex=>lib.rgb(...hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255));
        function page(p) {
            const H=p.getHeight();
            const box=(x,y,width,height,fill)=>p.drawRectangle({x,y:H-y-height,width,height,color:rgb(fill)});
            const line=(x,y,x2,y2,stroke=grid,thickness=0.65)=>p.drawLine({
                start:{x,y:H-y},end:{x:x2,y:H-y2},thickness,color:rgb(stroke)});
            const dot=(x,y,size,fill)=>p.drawCircle({x,y:H-y,size,color:rgb(fill)});
            function text(content,x,y,size=10,fill=ink,strong=false,max=530,right=false,lines=1) {
                const s=clean(content);
                if (!s) return;
                const font=strong?bold:regular;
                const raster=/[^\x20-\x7e\u00a0-\u00ff…‘’“”]/u.test(s);
                const canvas=raster?canvasFactory():null;
                const style=(strong?"bold ":"")+size+'px "Segoe UI", "Nirmala UI", "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
                const ctx=canvas?.getContext("2d");
                if (ctx) ctx.font=style;
                const width=t=>ctx?ctx.measureText(t).width:font.widthOfTextAtSize(t,size);
                const rows=[];
                let remaining=s;
                while (remaining && rows.length<lines) {
                    if (width(remaining)<=max) {rows.push(remaining); break;}
                    const last=rows.length===lines-1;
                    const chars=Array.from(remaining);
                    let lo=0,hi=chars.length;
                    while (hi-lo>1) {
                        const mid=(hi+lo)>>1;
                        if (width(chars.slice(0,mid).join("")+(last?"…":""))<=max) lo=mid;
                        else hi=mid;
                    }
                    let first=chars.slice(0,lo).join("");
                    if (!last && first.lastIndexOf(" ")>0) first=first.slice(0,first.lastIndexOf(" "));
                    rows.push(first.trimEnd()+(last?"…":""));
                    remaining=remaining.slice(first.length).trimStart();
                }
                rows.forEach((t,i)=>{
                    const left=right?x-width(t):x,baseline=y+i*(size+3);
                    if (!ctx) {
                        p.drawText(t,{font,x:left,y:H-baseline,size,color:rgb(fill)});
                        return;
                    }
                    const w=Math.ceil(width(t))+4,h=Math.ceil(2*size);
                    canvas.width=4*w;
                    canvas.height=4*h;
                    ctx.scale(4,4);
                    ctx.font=style;
                    ctx.fillStyle=fill;
                    ctx.fillText(t,2,1.25*size);
                    images.push(pdf.embedPng(canvas.toDataURL("image/png")).then(image=>{
                        p.drawImage(image,{x:left-2,y:H-baseline+1.25*size-h,width:w,height:h});
                    }));
                });
            }
            const tag=(c,x,y)=>{
                dot(x,y-3,7,color(c));
                text(c.letter,x-3,y,8,"#FFFFFF",true);
            };
            function video(row,x,y,width) {
                const url=links.watch(row);
                if (!url) return false;
                const link=pdf.context.obj({
                    Type:"Annot",Subtype:"Link",Rect:[x,H-y-3,x+width,H-y+11],Border:[0,0,0],
                    A:{Type:"Action",S:"URI",URI:lib.PDFString.of(url)}
                });
                p.node.addAnnot(pdf.context.register(link));
                return true;
            }
            return {text,box,line,dot,tag,video};
        }
        return {page,images};
    }

    function overview(draw,s) {
        const {text,box,line,tag}=draw;
        const {groups,metrics,profiles,notes,period,query,size,source}=s;
        const rows=metrics.concat(profiles);
        text(source+"    /    "+period+"    /    "+(size?"Latest "+size+" per channel":"All matching rows"),34,114,11,purple,true,526);
        const single=groups.length===1;
        const filter=query?"Title filter · "+query:"All video titles";
        if (s.focus) {
            text(s.focus,34,131,10,muted,false,322);
            text(filter,561,131,9,muted,false,193,true);
        } else text(filter,34,131,10,muted,false,526);
        text("Channel sample",34,157,14,ink,true);
        text("Uploads shown / matched",561,157,9,muted,false,200,true);
        const columns=profiles.length?["Subscribers","Channel views"]:["Earliest upload","Latest upload"];
        box(34,168,527,22,fog);
        text("CHANNEL",43,182,8,muted,true);
        const right=[267,357,449,552];
        ["Uploads","Median views",...columns].forEach((col,i)=>text(col.toUpperCase(),right[i],182,8,muted,true,94,true));
        groups.forEach((c,i)=>{
            const y=205+22*i;
            const dated=c.rows.filter(r=>r.date);
            tag(c,48,y);
            text(c.name,61,y,10,ink,true,146);
            const stats=profiles.length?profiles.slice(0,2).map(m=>m.entries[i].display):
                [dated.at(-1)?.date||"-",dated[0]?.date||"-"];
            const cells=[c.rows.length+" / "+c.matched,s.medians.entries[i].display,...stats];
            cells.forEach((v,j)=>text(v,right[j],y,9,ink,false,[58,84,86,97][j],true));
            line(34,y+8,561,y+8);
        });
        const top=223+groups.length*22;
        text(single?"Selected metrics":"Who leads each metric",34,top,14,ink,true);
        text(single?"Values reflect the chart selection.":profiles.length?"Averages use the filtered uploads. Channel totals stay fixed.":"Averages use the filtered uploads.",561,top,9,muted,false,300,true);
        box(34,top+12,527,22,"#EDE9FA");
        (single?["METRIC","SCOPE","VALUE","COVERAGE"]:["METRIC","HIGHEST REPORTED","VALUE","GAP TO NEXT"]).forEach((v,i)=>
            text(v,[43,167,412,427][i],top+26,8,purple,true,134,i===2));
        rows.forEach((m,i)=>{
            const y=top+51+i*25;
            if (i%2) box(34,y-15,527,25,"#F8F9FD");
            const highlight=m.leaders.length===1?color(m.leaders[0].c):muted;
            text(m.title+(m.partial?" *":""),43,y,9.5,ink,false,120);
            text(m.leader,167,y,9.5,highlight,true,148);
            text(m.result,412,y,9.5,ink,true,94,true);
            text(m.gap,427,y,9,muted,false,126);
        });
        const base=top+73+rows.length*25;
        text("AI insights",34,base,14,ink,true);
        text("Measured patterns in this selection",561,base,9,muted,false,210,true);
        const rowHeight=Math.min(58,(750-base-10)/notes.length);
        notes.forEach((note,i)=>{
            const y=base+12+i*rowHeight;
            box(34,y,527,rowHeight-4,i===0?"#ECF8F6":fog);
            box(34,y,3,rowHeight-4,i===0?mint:purple);
            text("0"+(i+1),46,y+15,9,i===0?mint:purple,true);
            text(note,70,y+15,10,ink,false,479,false,3);
        });
        line(34,755,561,755);
        const incomplete=rows.some(m=>m.partial);
        text(single?"Channel totals are channel-wide. A dash indicates unavailable data. Benchmarks use other uploads in the filtered sample.":
            incomplete?"* Only channels reporting this metric are compared. A dash indicates missing data or too few channels.":
            "The median is the middle view count. It is less sensitive to a single unusually popular upload than the average.",34,770,9,muted,false,527);
        text(single?"Interaction rate uses likes plus comments per 100 views. Different upload ages can affect results.":
            "Ties use displayed precision. Rate gaps are in percentage points (pp). Different upload ages can affect results.",34,785,9,muted,false,527);
    }

    function bars(draw,m,x,y,w,h) {
        const {box,text,line}=draw;
        box(x,y,w,h,fog);
        text(m.title,x+12,y+18,11,ink,true);
        const valid=m.entries.map(e=>e.amount).filter(Number.isFinite);
        if (!valid.length) {text("No reported values",x+12,y+44,10,muted);return;}
        const min=Math.min(0,...valid),max=Math.max(0,...valid);
        const axis=v=>x+30+(v-min)/(max-min||1)*(w-129);
        const stride=(h-32)/m.entries.length;
        m.entries.forEach(({c,amount,display},i)=>{
            const cy=y+28+(i+0.5)*stride;
            text(c.letter,x+12,cy+3,9,color(c),true);
            box(x+30,cy-3,w-129,6,"#E1E5F1");
            if (Number.isFinite(amount)) box(axis(Math.min(amount,0)),cy-3,Math.abs(axis(amount)-axis(0)),6,color(c));
            if (min<0) line(axis(0),cy-6,axis(0),cy+6,muted);
            text(display,x+w-11,cy+3,9,ink,true,85,true);
        });
    }
    function series(draw,s) {
        const {text,line,dot,box}=draw;
        const {metric,groups}=s;
        text(labels[metric]+" by upload",34,486,14,ink,true);
        text("Separate scales   /   up to 20 each   /   newest on the right",561,486,9,muted,false,300,true);
        const span=537/groups.length;
        groups.forEach((c,index)=>{
            const rows=c.rows.slice(0,20).reverse();
            const values=rows.map(r=>value(r,metric)).filter(Number.isFinite);
            const left=34+index*span,right=left+span-10;
            box(left,497,span-10,131,fog);
            text("Channel "+c.letter,left+9,513,9,color(c),true);
            if (!values.length) {text("No data",left+9,568,9,muted);return;}
            const min=Math.min(0,...values),max=Math.max(0,...values);
            const x=i=>rows.length===1?(left+right)/2:left+10+(right-left-20)*i/(rows.length-1);
            const y=v=>599-(v-min)/(max-min||1)*57;
            text(format(max,metric),left+9,534,8.5,muted,false,span-26);
            text(format(min,metric),left+9,616,8.5,muted,false,span-26);
            for (const v of new Set([min,max,0])) line(left+9,y(v),right-9,y(v),v===0?muted:grid);
            let prev=null;
            rows.forEach((r,i)=>{
                const v=value(r,metric);
                if (!Number.isFinite(v)) {prev=null;return;}
                if (prev) line(prev.left,prev.top,x(i),y(v),color(c),1.3);
                dot(x(i),y(v),rows.length>12?1.5:2.4,color(c));
                prev={left:x(i),top:y(v)};
            });
        });
    }
    function charts(draw,s) {
        const {text,tag,line}=draw;
        const {groups,metrics,metric}=s;
        text(groups.length===1 && groups[0].rows.length===1?"Selected upload":"Average per measured upload",34,118,14,ink,true);
        text("Each chart has its own scale",561,118,9,muted,false,210,true);
        const span=527/groups.length;
        groups.forEach((c,i)=>{
            const x=34+i*span;
            tag(c,x+8,141);
            text(c.name,x+21,141,9,ink,true,span-26);
        });
        const focus=metrics.find(m=>m.key===metric);
        const shown=[focus,...metrics.filter(m=>m!==focus)].slice(0,4);
        const height=shown.length>2?144:300;
        shown.forEach((m,i)=>{
            const wide=shown.length%2 && i===shown.length-1;
            bars(draw,m,34+(i%2)*269,157+Math.floor(i/2)*156,wide?527:258,height);
        });
        series(draw,s);
        text("Top upload by "+labels[metric].toLowerCase(),34,652,14,ink,true);
        text("Highest measured value per channel",561,652,9,muted,false,200,true);
        groups.forEach((c,i)=>{
            const row=insights.best(c.rows,metric);
            const y=676+19*i;
            tag(c,43,y);
            const linked=draw.video(row,57,y,331);
            if (linked) text("YouTube",57,y,9,purple,true,47);
            text(row?.title||"No measured upload",linked?104:57,y,9.5,ink,false,linked?284:331);
            text(row?.date||"-",454,y,9,muted,false,61,true);
            text(row?format(value(row,metric),metric):"-",559,y,9,ink,true,98,true);
        });
        line(34,765,561,765);
        text("Interaction rate uses likes plus comments per 100 views. Missing values are excluded. Lines follow upload order.",34,781,9,muted,false,527);
    }

    async function build(s,lib,bytes,{now=new Date(),canvasFactory=()=>document.createElement("canvas")}={}) {
        const pdf=await lib.PDFDocument.load(bytes);
        const [regular,bold]=await Promise.all([lib.StandardFonts.Helvetica,lib.StandardFonts.HelveticaBold].map(f=>pdf.embedFont(f)));
        pdf.setTitle("TrendPulse AI Pro | Channel comparison");
        pdf.setCreationDate(now);
        pdf.setModificationDate(now);
        const {page,images}=writer(pdf,lib,regular,bold,canvasFactory);
        const pages=pdf.getPages().map(p=>page(p));
        for (const p of pages) p.text(stamp(now),561,56,10,"#FFFFFF",false,143,true);
        overview(pages[0],s);
        charts(pages[1],s);
        await Promise.all(images);
        return pdf.save();
    }
    function library(url) {
        if (window.PDFLib) return Promise.resolve(window.PDFLib);
        return new Promise((resolve,reject)=>{
            const script=document.createElement("script");
            script.src=url;
            script.onload=()=>resolve(window.PDFLib);
            script.onerror=()=>{script.remove();reject(new Error("PDF library missing"));};
            document.head.append(script);
        });
    }
    async function create(selection,assets) {
        const [lib,response]=await Promise.all([library(assets.library),fetch(assets.sheet,{mode:"same-origin"})]);
        if (!response.ok) throw new Error("Comparison template missing");
        return build(selection,lib,await response.arrayBuffer());
    }
    function download(bytes) {
        const a=document.createElement("a");
        const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
        a.href=url;
        a.download="TrendPulse-Comparison-"+new Date().toISOString().slice(0,10)+".pdf";
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
    return {build,create,download,writer,library};
})(typeof module!=="undefined"?require("./creator-data.js"):CreatorData,
   typeof module!=="undefined"?require("./channel-insights.js"):ChannelInsights,
   typeof module!=="undefined"?require("./ask-analysis.js"):AskAnalysis);
if (typeof module!=="undefined") module.exports=ChannelReport;
