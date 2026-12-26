const test=require("node:test");
const assert=require("node:assert/strict");
const data=require("./static/studio/creator-data.js");
const model=require("./static/studio/creator-selection.js");
const compare=require("./static/studio/channel-data.js");
const chat=require("./static/studio/ask-analysis.js");
const earnings=require("./static/studio/earnings.js");

const input=data.importCSV([
    "Content,Video title,Content type,Views,Engaged views,Your estimated revenue (INR),RPM (INR)",
    "Total,,,50000,,50000,",
    'a,Live performance,Videos,"10,000",,₹350.50,12',
    "b,Reel,YouTube Shorts,5000,2000,,3.25",
    "c,Second,Short,6000,4000,0,100",
    "d,Missing,Shorts,10000,,,3",
    "e,Guide,Long-form,8000,,,",
    "f,Other #Shorts,,1200,1000,,20",
    "g,Stream,Live stream,2200,,-5,"
].join("\n"));
const rates={Videos:50,Shorts:2};

test("Studio amounts take priority, including zero and adjustments, with no Total duplication",()=>{
    const report=earnings.report(input,input.rows,rates);
    assert.equal(input.totals,1);
    assert.equal(input.currency,"INR");
    assert.equal(report.items.length,7);
    assert.deepEqual(report.items.map(i=>i.amount),[350.5,6.5,0,null,400,null,-5]);
    assert.equal(report.amount,752);
    assert.equal(report.reported,3);
    assert.equal(report.missing,2);
    assert.equal(report.groups.find(g=>g.format==="Shorts").engaged.amount,6000);
});

test("Only engaged views can price Shorts and a missing RPM is different from zero",()=>{
    const manual={manual:true};
    const row={format:"Shorts",views:32000,engaged:2000};
    assert.equal(earnings.report(manual,[row],rates).amount,4);
    assert.equal(earnings.report(manual,[row],{Shorts:0}).amount,0);
    assert.equal(earnings.report(manual,[row]).amount,null);
    assert.equal(earnings.report(manual,[{...row,engaged:null}],rates).amount,null);
    assert.equal(earnings.report(manual,[{...row,engaged:0}],rates).amount,0);
    assert.equal(earnings.estimate(1000,-1),null);
    assert.equal(earnings.input(""),null);
    assert.equal(earnings.input("0"),0);
    assert.equal(earnings.input("0.03"),0.03);
    assert.equal(earnings.input("2.5",true),null);
});

test("Public and archive sources cannot supply earnings, even for a tagged upload",()=>{
    const rows=[{title:"One #Shorts!",views:1000},{title:"#shortsfeed",views:2000},
        {title:"no tag",views:1200},{title:"Song #SHORTS",views:1500}];
    for (const source of [{rows},{rows,publicChannel:{},studio:true}]) {
        assert.equal(earnings.report(source,rows,rates),null);
        assert.deepEqual(earnings.columns(source,"INR",rates),[]);
    }
    const selected=model.select(rows,{...model.empty(),format:"tag"});
    assert.deepEqual(selected.visible,[rows[0],rows[3]]);
    assert.equal(compare.filter([{rows}],{format:"Shorts"}).groups[0].rows.length,0);
    assert.equal(earnings.reply({rows},"How much did they earn?").error,true);
});

test("Format filters apply to the Studio selection, charts and comparison before the size limit",()=>{
    const filtered=model.select(input.rows,{...model.empty(),format:"Shorts"});
    assert.equal(filtered.visible.length,3);
    assert.equal(data.summary(filtered.visible,"engaged").amount,6000);
    assert.equal(model.batches(filtered.visible,"engaged").points.length,2);
    const one=compare.filter([input],{format:"Shorts",size:1}).groups[0];
    assert.equal(one.rows.length,1);
    assert.equal(one.matched,3);
    assert.equal(one.rows[0].title,"Reel");
    assert.equal(earnings.report(one,one.rows).amount,6.5);
});

test("Currency checks reject conflicting headers and values",()=>{
    const table="Video title,Views,";
    assert.throws(()=>data.importCSV(table+"Revenue (INR),RPM (USD)\nA,1000,100,20"),/one currency/);
    assert.throws(()=>data.importCSV(table+"Revenue\nA,1000,₹500\nB,3000,$50"),/one currency/);
    assert.throws(()=>data.importCSV(table+"Revenue,Currency\nA,1000,500,INR\nB,3000,50,USD"),/one currency/);
    assert.throws(()=>data.importCSV(table+"Revenue,Estimated revenue\nA,1,30,40"),/one revenue/);
    const daily=data.importCSV("Date,Views,Estimated revenue (USD)\n2026-09-01,1000,$0.07");
    assert.equal(earnings.report(daily,daily.rows).amount,0.07);
});

test("CSV round trip keeps Studio and scenario data separate and protects spreadsheet cells",()=>{
    const rows=input.rows.map(r=>({...r,title:"="+r.title}));
    const out=data.csv(rows,["views","engaged"],false,earnings.columns(input,input.currency,rates));
    assert.match(out,/"'=Reel"/);
    const replay=data.importCSV(out);
    assert.equal(replay.rows[4].revenue,null);
    assert.equal(replay.rows[4].rpm,50);
    assert.equal(replay.rows[1].format,"Shorts");
    assert.equal(replay.rows[1].engaged,2000);
    assert.equal(earnings.report(replay,replay.rows).amount,752);
});

test("Earnings chat respects titles, Shorts, channel selection and missing values",()=>{
    const context={...input,metric:"views",earnings:earnings.report(input,input.rows,rates)};
    const response=earnings.reply(context,"Shorts se kitna paisa mila?");
    assert.match(response.text,/₹4\.88 – ₹8\.13/);
    assert.equal(response.charts[0].points[0].amount,6.5);
    assert.equal(response.charts[0].points[0].display,"₹4.88 – ₹8.13");
    assert.match(response.text,/1 missing/);
    assert.equal(response.charts[0].points.length,2);
    assert.equal(response.charts[0].points[0].row,input.rows[1]);
    assert.equal(earnings.reply(context,'Revenue for "Guide"').charts[0].points[0].amount,400);
    assert.ok(earnings.reply(context,"Predict earnings next year").error);
    const channels=[{...input,name:"Music",letter:"A"},{...input,name:"Science",letter:"B",currency:"USD"}];
    const single=earnings.reply({channels,mode:"csv"},"Show earnings for Science",compare.resolve);
    assert.equal(single.charts.length,1);
    assert.equal(single.charts[0].points[0].letter,"B");
    assert.match(single.text,/\$/);
    assert.doesNotMatch(single.text,/₹/);
    assert.match(chat.answer(context,"Total engaged views for Shorts").text,/6,000/);
});

test("Ranges vary only RPM estimates and preserve zero, adjustments and ineligible rows",()=>{
    const result=earnings.report(input,input.rows,{...rates,spread:50});
    assert.deepEqual([result.low,result.amount,result.high],[548.75,752,955.25]);
    assert.deepEqual(result.items.map(i=>earnings.range(i,"INR")),[
        "₹350.50","₹3.25 – ₹9.75","₹0.00","—","₹200.00 – ₹600.00","—","-₹5.00"
    ]);
    const shorts=result.groups.find(g=>g.format==="Shorts");
    assert.equal(earnings.range(shorts,"INR"),"₹3.25 – ₹9.75");
    assert.equal(shorts.missing,1);
    const fixed=earnings.report(input,input.rows,{...rates,spread:0});
    assert.equal(earnings.range(fixed,"INR"),"₹752.00");
    assert.equal(earnings.range(earnings.report(input,[],rates),"INR"),"—");
});

test("CSV range settings round trip and chat uses the chosen variation",()=>{
    const out=data.csv(input.rows,["views","engaged"],false,earnings.columns(input,"INR",{...rates,spread:10}));
    assert.match(out,/TrendPulse low \(INR\),TrendPulse high \(INR\)/);
    const replay=data.importCSV(out);
    assert.equal(replay.spread,10);
    const result=earnings.report(replay,replay.rows);
    assert.equal(earnings.range(result,"INR"),"₹711.35 – ₹792.65");
    const ctx={channels:[{...replay,name:"A",letter:"A"}],mode:"csv",spread:50};
    assert.match(earnings.reply(ctx,"Show earnings range",compare.resolve).text,/₹548\.75 – ₹955\.25/);
    assert.throws(()=>data.importCSV("Video title,Views,RPM variation (%)\nA,500,200"),/variation/);
});
