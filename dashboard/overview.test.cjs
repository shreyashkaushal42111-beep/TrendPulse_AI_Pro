"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {measure,selectRows,rangeOf,ranked,timeline,channelValues,insightText}=require("./static/studio/pulse.js");

const data=[
    {pk:7,channel_name:"Alpha",title:"City guide",words:["city"],views:500,likes:95,comments_count:5,upload_date:"2026-12-03T23:59:00+05:30"},
    {pk:8,channel_name:"Alpha",title:"City lights",words:["city"],views:1500,likes:25,comments_count:5,upload_date:"2026-12-05T00:01:00+05:30"},
    {pk:9,channel_name:"Beta",title:"Tour",words:["tour"],views:10000,likes:35,comments_count:45,upload_date:"2026-12-05T00:01:00+05:30"}
];

test("Channel, publication, chart, search and title selections intersect without changing the input",()=>{
    const filters={q:"CITY",channel:"Alpha",from:"2026-12-02",to:"2026-12-05",bucket:{start:"2026-12-05",end:"2026-12-05"},word:"city",range:0};
    assert.deepEqual(selectRows(data,filters),[data[1]]);
    assert.deepEqual(selectRows(data,filters,"bucket"),data.slice(0,2));
    assert.deepEqual(selectRows(data,{...filters,video:7}),[]);
    assert.deepEqual(selectRows(data,{...filters,video:7},"video"),[data[1]]);
    assert.equal(selectRows(data,{q:"  beta  "})[0].pk,9);
    assert.equal(selectRows(data,{to:"2026-12-04"}).length,1);
    assert.deepEqual([9999,10000,100000,1000000].map(views=>rangeOf({views})),[0,1,2,3]);
});

test("home chart selections preserve the exact list while switching channels and topics",()=>{
    const scope={ids:new Set([7,9])};
    assert.deepEqual(selectRows(data,{scope,channel:"Alpha"}),[data[0]]);
    assert.deepEqual(selectRows(data,{scope,channel:"Alpha"},"channel"),[data[0],data[2]]);
    assert.deepEqual(selectRows(data,{scope,word:"city"}),[data[0]]);
});

test("country charts distinguish hidden counters from reported zero",()=>{
    const withheld={...data[0],likes:null,comments_count:null};
    assert.equal(measure([withheld],"likes"),null);
    assert.equal(measure([{...withheld,likes:0}],"likes"),0);
    assert.equal(measure([withheld,data[0]],"likes"),data[0].likes);
    assert.equal(measure([withheld],"rate"),null);
});

test("Historical points match archived video IDs even when titles have changed",()=>{
    const state={word:"travel",capture:{ids:[9,19]}};
    assert.deepEqual(selectRows(data,state),[data[2]]);
    assert.deepEqual(selectRows(data,{...state,channel:"Alpha"}),[]);
    assert.deepEqual(selectRows(data,state,"word"),data);
    assert.deepEqual(selectRows(data,{capture:{ids:[]}}),[]);
});

test("Rates are view-weighted and never use an unavailable denominator",()=>{
    const zero={...data[1],views:0};
    assert.equal(measure([zero],"rate"),null);
    assert.equal(measure([...data.slice(0,2),zero],"rate"),6.5);
    assert.deepEqual(channelValues(data,"rate").map(c=>c.value),[6.5,0.8]);
    assert.equal(measure(data,"videos"),3);
    assert.equal(ranked(data,"likes")[0].pk,7);
    assert.equal(ranked(data,"views")[0].pk,9);
    assert.match(insightText(data,"views")[0],/Beta.*10,000/);
    assert.match(insightText(data,"rate")[0],/Alpha.*6.50%/);
    assert.deepEqual(insightText([],"views"),[]);
});

test("Publish dates stay in local time, fill gaps and split long time ranges into at most 14 bins",()=>{
    assert.deepEqual(timeline(data,"views").map(b=>[b.start,b.count,b.value]),[
        ["2026-12-03",1,500],["2026-12-04",0,0],["2026-12-05",2,11500]
    ]);
    assert.equal(timeline(data,"rate")[1].value,null);
    assert.deepEqual(timeline([{upload_date:null}],"views"),[]);
    const items=[...data,{...data[1],upload_date:"2025-04-05"}];
    const bins=timeline(items,"comments_count");
    assert.ok(bins.length<=14);
    assert.equal(bins.reduce((sum,b)=>sum+b.count,0),items.length);
    assert.equal(bins.at(-1).end,"2026-12-05");
    assert.equal(bins.reduce((sum,b)=>sum+b.value,0),measure(items,"comments_count"));
});
