"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {filter}=require("./static/studio/channel-data.js");
const {snapshot,best}=require("./static/studio/channel-insights.js");
const {build}=require("./static/studio/channel-report.js");
const studio=path.join(__dirname,"static/studio");
const sources=[
    {name:"First",publicChannel:{subscribers:10,videos:20,views:21000},
        rows:[100,100,100,100,9600].map((views,i)=>({title:"Stage "+i,views,likes:1,comments:1,date:"2026-04-0"+(i+1)}))},
    {name:"Second",publicChannel:{subscribers:null,videos:40,views:12000},
        rows:[5,5,5,5,45].map((likes,i)=>({title:"Track "+i,views:200,likes,comments:1,date:"2026-04-0"+(i+1)}))}
];
const make=(input=sources,opts={})=>snapshot(filter(input,opts).groups,{source:"YouTube public uploads",mode:"public",...opts});
const by=(s,k)=>s.metrics.find(m=>m.key===k);

test("a selected channel or video has measured KPIs and a within-channel benchmark",()=>{
    const parent=make().groups[1];
    const single=snapshot([parent],{mode:"public"});
    assert.equal(by(single,"views").result,"200");
    assert.equal(by(single,"views").leader,"Selected average");
    assert.equal(single.profiles[0].result,"-");
    const row=parent.rows[0];
    const focused=snapshot([{...parent,rows:[row]}],{mode:"public",parent,focus:"Upload · "+row.title});
    assert.equal(by(focused,"likes").result,"45");
    assert.equal(by(focused,"likes").title,"Likes");
    assert.equal(focused.profiles[1].result,"12,000");
    assert.match(focused.notes.join(" "),/Track 4.*median.*other 4 filtered uploads/);
    assert.doesNotMatch(focused.notes.join(" "),/First|leads/);
    assert.equal(focused.focus,"Upload · Track 4");
    assert.equal(parent.rows.length,5);
});

test("separates reach from typical views and compares rates against same-channel neighbors",()=>{
    const s=make();
    assert.equal(by(s,"views").result,"2,000");
    assert.equal(by(s,"views").gap,"1,800 over B");
    assert.equal(s.medians.leader,"B · Second");
    assert.equal(by(s,"rate").leader,"B · Second");
    assert.equal(by(s,"rate").result,"7.00%");
    assert.equal(by(s,"rate").gap,"5.4 pp over A");
    assert.match(s.notes.join(" "),/96.00%.*Second leads on median views/);
    assert.match(s.notes.join(" "),/Track 4.*20 percentage points.*4 uploads/);
    assert.equal(best(s.groups[0].rows,"views").title,"Stage 4");
});

test("missing profile counts and filters cannot produce a winner by default",()=>{
    const s=make(sources,{query:"Track",size:2});
    assert.equal(s.profiles[0].leaders.length,0);
    assert.equal(s.profiles[1].leader,"A · First");
    assert.equal(by(s,"views").leaders.length,0);
    assert.equal(by(s,"views").entries[1].count,2);
    assert.match(s.notes[0],/no matching/);
    assert.equal(make(sources,{query:"absent"}).canExport,false);
    const extra={...sources[1],name:"Third",publicChannel:{subscribers:50}};
    const t=make([...sources,extra]).profiles[0];
    assert.equal(t.partial,true);
    assert.equal(t.coverage,"2 of 3 channels reporting");
    assert.equal(t.leader,"C · Third");
});

test("rounding ties, negative values, zero views and absent engagement remain distinct",()=>{
    const s=make([-3,-1,-2].map((subscribers,i)=>({name:"Data "+i,rows:[
        {title:"X",views:100000,likes:100+i,comments:0,subscribers},
        {title:"Y",views:0,likes:null,comments:0,subscribers}
    ]})),{mode:"csv",size:0});
    assert.equal(s.profiles.length,0);
    assert.equal(by(s,"rate").leaders.length,3);
    assert.equal(by(s,"rate").entries[0].count,1);
    assert.equal(by(s,"subscribers").leader,"B · Data 1");
    assert.equal(by(s,"subscribers").gap,"1 over C");
    assert.equal(by(s,"views").entries[0].count,2);
    assert.equal(by(s,"comments").result,"0");
});

test("comparison PDF links open the measured video on YouTube",async()=>{
    const lib=require("./static/studio/vendor/pdf-lib.min.js");
    const template=fs.readFileSync(path.join(studio,"comparison-sheet.pdf"));
    const report=make(sources.map(c=>({...c,rows:c.rows.map(row=>({...row,video_id:"abc-DEF_123"}))})));
    const pdf=await lib.PDFDocument.load(await build(report,lib,template));
    const annotations=pdf.getPages()[1].node.Annots();
    assert.equal(annotations.size(),2);
    const action=annotations.lookup(0).lookup(lib.PDFName.of("A"));
    assert.equal(action.lookup(lib.PDFName.of("URI")).decodeText(),"https://www.youtube.com/watch?v=abc-DEF_123");
});

test("the bundled template produces two PDF pages including the selected metric for five channels",async()=>{
    const lib=require("./static/studio/vendor/pdf-lib.min.js");
    const template=fs.readFileSync(path.join(studio,"comparison-sheet.pdf"));
    const model=make(Array.from("ABCDE",name=>({...sources[0],name})),{metric:"rate",size:5});
    const bytes=await build(model,lib,template);
    assert.equal(Buffer.from(bytes.slice(0,5)).toString(),"%PDF-");
    assert.ok(bytes.length>template.length);
    const pdf=await lib.PDFDocument.load(bytes);
    assert.equal(pdf.getPageCount(),2);
    assert.match(pdf.getTitle(),/TrendPulse/);
});
