"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const fs=require("node:fs");
const {join}=require("node:path");
const {summary,importCSV}=require("./static/studio/creator-data.js");
const {empty,viewRanges,select,batches,week}=require("./static/studio/creator-selection.js");
const {rows}=importCSV(fs.readFileSync(join(__dirname,"static/studio/example-channel.csv"),"utf8"));

test("A weekday and a view slice filter KPIs while other choices stay available",()=>{
    const days=week(rows,"views");
    assert.equal(days[0].amount,24300);
    const monday={...empty(),day:0};
    const first=select(rows,monday);
    assert.deepEqual(first.visible,days[0].items);
    assert.equal(first.byDay.length,8);
    const high=viewRanges(rows).at(-1);
    const scoped=select(rows,{...monday,band:high});
    assert.equal(scoped.visible.length,1);
    assert.equal(summary(scoped.visible,"views").amount,12300);
    assert.equal(scoped.byDay.length,3);
    assert.equal(scoped.byBand.length,2);
    assert.deepEqual(scoped.ranked,scoped.visible);
    assert.deepEqual(scoped.byDate,scoped.visible);
    assert.equal(select(rows,{...monday,query:"train"}).visible.length,0);
    assert.deepEqual(select(rows,empty()).visible,rows);
});

test("Long timelines keep repeated titles distinct and map a group to its exact rows",()=>{
    const data=Array.from({length:80},(_,i)=>({title:"Same title",date:"2026-02-02",views:200+i,likes:5,comments:3}));
    const {points}=batches(data,"views");
    assert.equal(points.length,20);
    assert.equal(points[0].amount,806);
    const group={chart:"timeline",members:new Set(points[0].items)};
    const scoped=select(data,{...empty(),group});
    assert.equal(scoped.byDate.length,80);
    assert.deepEqual(scoped.visible,data.slice(0,4));
    const focused=select(data,{...empty(),group,focus:data[2]});
    assert.deepEqual(focused.visible,[data[2]]);
    assert.deepEqual(focused.ranked,data.slice(0,4));
    assert.equal(select(data,{...empty(),group,focus:data[6]}).visible.length,0);
});

test("Capture drill-down preserves unknown values and excludes later counters and references",()=>{
    const history=[{time:"2026-02-12T09:00:00",views:200,likes:null,comments:3},
        {time:"2026-02-13T09:00:00",views:480,likes:90,comments:10}];
    const video={...rows[0],history,...history[1],observed:history[1].time,reference:{views:{median:600}}};
    const result=select([video,...rows],{...empty(),focus:video,capture:history[0]});
    for(const scope of [result.visible,result.ranked,result.byDate,result.byBand,result.byDay]) {
        assert.equal(scope.length,1);
        assert.equal(scope[0].views,200);
        assert.equal(summary(scope,"rate").amount,null);
        assert.equal(scope[0].history.length,1);
        assert.deepEqual(scope[0].reference,{});
    }
    assert.equal(result.single,video);
    assert.equal(video.views,480);
    assert.equal(video.history.length,2);
});

test("Daily rates ignore withheld counts and date ranges are inclusive",()=>{
    const daily=importCSV("Date,Views,Likes,Comments\n2026-05-01,40,7,0\n2026-05-04,10,,1\n2026-05-11,50,10,2").rows;
    const {visible}=select(daily,{...empty(),period:"custom",from:"2026-05-04",to:"2026-05-11"});
    assert.equal(visible.length,2);
    assert.equal(week(visible,"rate")[0].amount,24);
    assert.equal(select(daily,{...empty(),period:"7"}).visible.length,1);
    const chosen=select(rows,{...empty(),query:"jaipur",group:{chart:"chat",members:new Set([rows[2],rows[4]])}});
    assert.deepEqual(chosen.visible,[rows[2]]);
    assert.deepEqual(chosen.byDate,chosen.visible);
});

test("Every view value belongs to exactly one range including ties and missing values",()=>{
    for (const values of [[0,0,0,0,9],[100,100,100],[null,0,2,2,3,3,3],[null,null],[]]) {
        const ranges=viewRanges(values.map(views=>({views})));
        for(const n of values) assert.equal(ranges.filter(b=>b.includes(n)).length,1);
        for(const b of ranges) assert.ok(values.some(n=>b.includes(n)));
    }
});
